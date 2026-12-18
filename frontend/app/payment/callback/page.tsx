"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle, Clock, Loader2, RefreshCw, Smartphone, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import type { PaystackVerification } from "@/lib/api/orders";
import { paymentMethodLabel, PAYMENT_WINDOW_MINUTES } from "@/lib/payment";
import { openPaystackCheckout, paymentResultPath, preloadPaystack } from "@/lib/paystack-checkout";
import { useRouter } from "next/navigation";

/** While a payment is undecided, ask again this often, for this long. */
const POLL_EVERY_MS = 4000;
const POLL_FOR_MS = 3 * 60 * 1000;

type View =
  | { kind: "checking" }
  | { kind: "result"; result: PaystackVerification; stillWaiting?: boolean }
  | { kind: "error"; message: string };

function PaymentCallbackContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  // Paystack's checkout opens over this page; load its script ahead of time
  useEffect(() => {
    preloadPaystack().catch(() => {});
  }, []);
  const reference = searchParams.get("reference") || searchParams.get("trxref");
  const [view, setView] = useState<View>(
    reference ? { kind: "checking" } : { kind: "error", message: "This page needs a payment reference. Find your order under My orders." },
  );
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const startedAt = useRef(0);

  const check = useCallback(async (): Promise<PaystackVerification | null> => {
    const res = await api.verifyPaystackPayment(reference!);
    if (res.success && res.data) return res.data;
    setView({
      kind: "error",
      message:
        res.status === 401
          ? "Sign in to see how your payment went."
          : res.message || "We couldn't check your payment. Find your order under My orders.",
    });
    return null;
  }, [reference]);

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    startedAt.current = Date.now();

    const run = async () => {
      const result = await check().catch(() => null);
      if (cancelled || !result) return;
      if (result.status === "PENDING") {
        const stillWaiting = Date.now() - startedAt.current > POLL_FOR_MS;
        setView({ kind: "result", result, stillWaiting });
        if (!stillWaiting) timer = setTimeout(run, POLL_EVERY_MS);
        return;
      }
      setView({ kind: "result", result });
    };
    void run();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [reference, check]);

  const payAgain = async (orderId: string) => {
    setRetrying(true);
    setRetryError(null);
    const res = await api.startPayment(orderId).catch(() => null);
    if (res?.success && res.data?.authorizationUrl) {
      const how = await openPaystackCheckout(res.data);
      // A new attempt has a new reference: show its result
      if (how === "closed") {
        setRetrying(false);
        setView({ kind: "checking" });
        router.replace(paymentResultPath(res.data.reference));
      }
      return;
    }
    setRetrying(false);
    setRetryError(res?.message || "The payment couldn't be started. Try again in a moment.");
  };

  if (view.kind === "checking") {
    return (
      <Card>
        <Loader2 className="h-12 w-12 text-blue-600 animate-spin mx-auto mb-4" aria-hidden="true" />
        <h1 className="text-xl font-bold text-slate-900 mb-2">Checking your payment</h1>
        <p className="text-slate-500">This takes a few seconds.</p>
      </Card>
    );
  }

  if (view.kind === "error") {
    return (
      <Card>
        <Badge tone="slate" icon={XCircle} />
        <h1 className="text-xl font-bold text-slate-900 mb-2">We couldn&apos;t show your payment</h1>
        <p className="text-slate-500 mb-6" role="alert">{view.message}</p>
        <div className="space-y-3">
          <PrimaryLink href="/account/orders">Go to my orders</PrimaryLink>
          <SecondaryLink href="/">Continue shopping</SecondaryLink>
        </div>
      </Card>
    );
  }

  const { result } = view;
  const orderHref = `/account/orders/${result.orderId}`;

  if (result.status === "SUCCESS") {
    return (
      <Card>
        <Badge tone="green" icon={CheckCircle} />
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Payment received</h1>
        <p className="text-slate-500 mb-6">Medaase! Your order is confirmed, and the sellers are getting it ready.</p>
        <Details result={result} />
        <div className="space-y-3">
          <PrimaryLink href={orderHref}>View order</PrimaryLink>
          <SecondaryLink href="/">Continue shopping</SecondaryLink>
        </div>
      </Card>
    );
  }

  if (result.status === "PENDING") {
    return (
      <Card>
        <Badge tone="amber" icon={view.stillWaiting ? Clock : Smartphone} />
        <h1 className="text-xl font-bold text-slate-900 mb-2">
          {view.stillWaiting ? "Still waiting for your payment" : "Approve the payment on your phone"}
        </h1>
        <p className="text-slate-500 mb-2" aria-live="polite">
          {view.stillWaiting
            ? "We haven't heard back yet. If you approved it, your order will be confirmed shortly and we'll email you."
            : "If you paid with mobile money, check your phone for the prompt and enter your PIN. This page updates by itself."}
        </p>
        {!view.stillWaiting && <Loader2 className="h-6 w-6 text-amber-500 animate-spin mx-auto my-4" aria-label="Waiting" />}
        <Details result={result} />
        <div className="space-y-3">
          <PrimaryLink href={orderHref}>View order</PrimaryLink>
        </div>
      </Card>
    );
  }

  // FAILED or ABANDONED
  const declined = result.status === "FAILED";
  return (
    <Card>
      <Badge tone="red" icon={XCircle} />
      <h1 className="text-2xl font-bold text-slate-900 mb-2">{declined ? "Payment declined" : "Payment not finished"}</h1>
      <p className="text-slate-500 mb-2">
        {declined
          ? result.message || "Your payment didn't go through."
          : "You left the payment page before paying. Nothing was taken from your account."}
      </p>
      {result.canRetry ? (
        <p className="text-sm text-slate-400 mb-6">
          Your order is saved. Pay within {PAYMENT_WINDOW_MINUTES} minutes of placing it, or it is cancelled and the items go
          back on sale.
        </p>
      ) : (
        <p className="text-sm text-slate-400 mb-6">This order was closed. Place a new order from your cart.</p>
      )}
      {retryError && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {retryError}
        </p>
      )}
      <div className="space-y-3">
        {result.canRetry && (
          <button
            type="button"
            onClick={() => void payAgain(result.orderId)}
            disabled={retrying}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 font-bold text-white transition hover:bg-blue-700 disabled:opacity-70"
          >
            {retrying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            {retrying ? "Taking you to payment…" : "Try again"}
          </button>
        )}
        <SecondaryLink href={orderHref}>View order</SecondaryLink>
      </div>
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[70vh] bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="bg-white rounded-2xl shadow-lg p-6 sm:p-8 max-w-md w-full text-center">{children}</div>
    </div>
  );
}

const TONES = {
  green: "bg-green-100 text-green-600",
  amber: "bg-amber-100 text-amber-600",
  red: "bg-red-100 text-red-600",
  slate: "bg-slate-100 text-slate-500",
};

function Badge({ tone, icon: Icon }: { tone: keyof typeof TONES; icon: typeof CheckCircle }) {
  return (
    <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${TONES[tone]}`}>
      <Icon className="h-9 w-9" aria-hidden="true" />
    </div>
  );
}

function Details({ result }: { result: PaystackVerification }) {
  const rows: [string, string][] = [
    ["Order", result.orderNumber],
    ["Amount", `₵${result.amount.toLocaleString("en-GH", { minimumFractionDigits: 2 })}`],
    ["Method", paymentMethodLabel(result.method)],
  ];
  if (result.cardLast4) rows.push(["Card", `${result.cardBrand ? `${result.cardBrand} ` : ""}•••• ${result.cardLast4}`]);
  return (
    <dl className="bg-slate-50 rounded-xl p-4 mb-6 text-left space-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-slate-500">{label}</dt>
          <dd className="font-medium text-slate-900 text-right">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function PrimaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="block w-full bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 transition">
      {children}
    </Link>
  );
}

function SecondaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="block w-full bg-slate-100 text-slate-700 py-3 rounded-xl font-medium hover:bg-slate-200 transition">
      {children}
    </Link>
  );
}

export default function PaymentCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] bg-slate-50 flex items-center justify-center">
          <Loader2 className="h-8 w-8 text-blue-600 animate-spin" />
        </div>
      }
    >
      <PaymentCallbackContent />
    </Suspense>
  );
}

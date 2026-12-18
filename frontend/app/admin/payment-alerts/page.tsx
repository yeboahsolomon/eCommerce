"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { adminQueries } from "@/lib/admin-queries";
import { AdminPagination, FetchingBar, QueryErrorBanner, TableSkeleton, formatDateTime, formatPesewas } from "@/components/admin/AdminUI";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import { api } from "@/lib/api";
import type { PaymentAlert, PaymentAlertKind, PaymentAlertStatus } from "@/types/admin";

/** What each problem is, and what usually settles it. */
const KINDS: Record<PaymentAlertKind, { title: string; advice: string; tone: string }> = {
  UNMATCHED_PAYMENT: {
    title: "Payment matches no order",
    advice:
      "Paystack took this money, but no order here matches it. Refund it, unless it belongs to another app on the same Paystack account.",
    tone: "border-red-500/30 bg-red-500/10 text-red-300",
  },
  DOUBLE_PAYMENT: {
    title: "Order paid twice",
    advice: "The order was already paid, so this second payment is extra. Refund it.",
    tone: "border-red-500/30 bg-red-500/10 text-red-300",
  },
  AMOUNT_MISMATCH: {
    title: "Wrong amount paid",
    advice:
      "The amount paid isn't the order total, so the order wasn't confirmed. Refund it; the buyer can then pay the right amount from their order page.",
    tone: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  },
  LATE_REFUND_FAILED: {
    title: "Late payment not refunded",
    advice: "The buyer paid after the order was cancelled, and the automatic refund failed. Refund it.",
    tone: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  },
  MISSING_AT_PAYSTACK: {
    title: "Paid here, not at Paystack",
    advice:
      "This order is marked as paid, but Paystack doesn't show the payment as successful. Check it in the Paystack dashboard before the seller ships or is paid out.",
    tone: "border-red-500/30 bg-red-500/10 text-red-300",
  },
};

const TABS: { value: PaymentAlertStatus; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "all", label: "All" },
];

export default function PaymentAlertsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<PaymentAlertStatus>("open");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toRefund, setToRefund] = useState<PaymentAlert | null>(null);
  const [toResolve, setToResolve] = useState<PaymentAlert | null>(null);
  const [note, setNote] = useState("");

  const alertsQuery = useQuery(adminQueries.paymentAlerts({ status, page, limit: 20 }));
  const alerts = alertsQuery.data?.alerts ?? [];
  const open = alertsQuery.data?.open ?? 0;
  const pagination = alertsQuery.data?.pagination;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "payment-alerts"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "badges"] });
  };

  const closeModals = () => {
    setToRefund(null);
    setToResolve(null);
    setNote("");
  };

  const act = async (alert: PaymentAlert, action: "refund" | "resolve", text: string) => {
    closeModals();
    setBusyId(alert.id);
    try {
      const res =
        action === "refund" ? await api.refundPaymentAlert(alert.id, text || undefined) : await api.resolvePaymentAlert(alert.id, text);
      if (res.success) toast.success(action === "refund" ? "Refunded through Paystack" : "Marked as resolved");
      else toast.error(res.message || "That didn't work. Try again.");
    } catch {
      toast.error("That didn't work. Check your connection and try again.");
    } finally {
      refresh(); // also after a failure: the alert may have changed
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Payment alerts</h1>
        <p className="text-sm text-slate-400 mt-1 max-w-2xl">
          Payments that need a person: money that matches no order, orders paid twice, wrong amounts, refunds that failed,
          and differences the daily check against Paystack finds.
        </p>
      </div>

      <div role="tablist" aria-label="Which alerts" className="inline-flex rounded-lg border border-slate-700 bg-slate-800/60 p-1">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            role="tab"
            aria-selected={status === tab.value}
            onClick={() => {
              setStatus(tab.value);
              setPage(1);
            }}
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              status === tab.value ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            {tab.label}
            {tab.value === "open" && open > 0 && (
              <span className="ml-2 rounded-full bg-red-500/20 px-1.5 py-0.5 text-xs font-semibold text-red-300">{open}</span>
            )}
          </button>
        ))}
      </div>

      {alertsQuery.isError && <QueryErrorBanner error={alertsQuery.error} onRetry={() => alertsQuery.refetch()} />}

      <div className="bg-slate-800/50 rounded-xl border border-slate-700 overflow-hidden">
        <FetchingBar active={alertsQuery.isFetching && !alertsQuery.isPending} />
        {alertsQuery.isPending ? (
          <TableSkeleton rows={4} cols={3} />
        ) : alerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <ShieldCheck className="w-12 h-12 mb-3 text-emerald-500/70" aria-hidden="true" />
            <p className="font-medium text-white">{status === "open" ? "Nothing needs attention" : "No alerts here"}</p>
            <p className="mt-1 text-sm text-slate-400 max-w-md">
              {status === "open"
                ? "Every payment Paystack reported matches an order. New problems show up here and in the bell."
                : "Alerts you resolve or refund are kept here."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-700/60">
            {alerts.map((alert) => {
              const kind = KINDS[alert.kind];
              const busy = busyId === alert.id;
              return (
                <li key={alert.id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${kind.tone}`}>
                          {kind.title}
                        </span>
                        {alert.amountInPesewas != null && (
                          <span className="text-sm font-semibold text-white">{formatPesewas(alert.amountInPesewas)}</span>
                        )}
                        <span className="text-xs text-slate-500">{formatDateTime(alert.createdAt)}</span>
                      </div>
                      <p className="text-sm text-slate-200 break-words">{alert.message}</p>
                      {!alert.resolvedAt && <p className="text-sm text-slate-400">{kind.advice}</p>}
                      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400">
                        <div className="flex gap-1.5">
                          <dt>Paystack reference</dt>
                          <dd className="font-medium text-slate-200 break-all">{alert.reference}</dd>
                        </div>
                        {alert.orderId && (
                          <div className="flex gap-1.5">
                            <dt>Order</dt>
                            <dd>
                              <Link href={`/admin/orders/${alert.orderId}`} className="font-medium text-blue-400 hover:text-blue-300 hover:underline">
                                {alert.orderNumber ?? "Open order"}
                              </Link>
                            </dd>
                          </div>
                        )}
                      </dl>
                      {alert.resolvedAt && (
                        <p className="flex items-start gap-1.5 text-sm text-emerald-300">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            {alert.resolution || "Resolved"}
                            <span className="text-slate-500"> · {formatDateTime(alert.resolvedAt)}</span>
                          </span>
                        </p>
                      )}
                    </div>

                    {!alert.resolvedAt && (
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {alert.canRefund && (
                          <button
                            onClick={() => setToRefund(alert)}
                            disabled={busy}
                            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                          >
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RotateCcw className="h-4 w-4" aria-hidden="true" />}
                            {alert.amountInPesewas != null ? `Refund ${formatPesewas(alert.amountInPesewas)}` : "Refund"}
                          </button>
                        )}
                        <button
                          onClick={() => setToResolve(alert)}
                          disabled={busy}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-600 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700/60 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Mark resolved
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {pagination && <AdminPagination page={page} pages={pagination.pages} total={pagination.total} onPageChange={setPage} />}
      </div>

      <ConfirmationModal
        isOpen={!!toRefund}
        title="Refund through Paystack"
        message={
          toRefund
            ? `Give ${toRefund.amountInPesewas != null ? formatPesewas(toRefund.amountInPesewas) : "this payment"} back to the buyer (${toRefund.reference})? Paystack returns it to the card or wallet that paid. This can't be undone.`
            : ""
        }
        confirmLabel="Refund"
        onConfirm={() => toRefund && act(toRefund, "refund", note.trim())}
        onCancel={closeModals}
        isDangerous
      >
        <label htmlFor="refund-note" className="block text-sm font-medium text-slate-300 mt-4 mb-1.5">
          Note (optional, kept with the alert)
        </label>
        <textarea
          id="refund-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={300}
          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </ConfirmationModal>

      <ConfirmationModal
        isOpen={!!toResolve}
        title="Mark as resolved"
        message="Say what was done, so whoever reads this later knows. Nothing is refunded."
        confirmLabel="Mark resolved"
        onConfirm={() => {
          if (toResolve && note.trim().length >= 3) void act(toResolve, "resolve", note.trim());
          else toast.error("Say what was done (at least 3 characters).");
        }}
        onCancel={closeModals}
      >
        <label htmlFor="resolve-note" className="block text-sm font-medium text-slate-300 mt-4 mb-1.5">
          What was done
        </label>
        <textarea
          id="resolve-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={400}
          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="e.g. Belongs to our other shop on the same Paystack account"
        />
      </ConfirmationModal>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Loader2, CheckCircle2, XCircle, Clock, AlertCircle, RefreshCw, ChevronRight,
  FileText, Search, Store, Mail, PackagePlus, Settings, Wallet, ShieldAlert, Check,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { loginHref } from "@/lib/auth-redirect";

import { useSite } from "@/context/SiteContext";
type ApplicationStatus = "PENDING" | "REVIEWING" | "APPROVED" | "REJECTED" | "INFO_REQUESTED";

interface SellerApplication {
  id: string;
  status: ApplicationStatus;
  storeName?: string;
  businessType?: "INDIVIDUAL" | "BUSINESS";
  ghanaRegion?: string;
  rejectionReason?: string | null;
  adminNotes?: string | null;
  createdAt: string;
  updatedAt?: string;
  reviewedAt?: string | null;
}

/** Poll while a decision is pending; stop once the application is decided. */
const POLL_MS = 30_000;
const isAwaitingReview = (s?: ApplicationStatus) => s === "PENDING" || s === "REVIEWING";

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

const formatTime = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

// ─── Status presentation ────────────────────────────────────────────────

const STATUS_META: Record<
  ApplicationStatus | "SUSPENDED",
  { label: string; title: string; icon: typeof Clock; tone: string; badge: string }
> = {
  PENDING: {
    label: "Under review",
    title: "We're reviewing your application",
    icon: Clock,
    tone: "from-amber-400 to-orange-500",
    badge: "bg-amber-100 text-amber-800",
  },
  REVIEWING: {
    label: "In review",
    title: "A reviewer is checking your details",
    icon: Search,
    tone: "from-amber-400 to-orange-500",
    badge: "bg-amber-100 text-amber-800",
  },
  INFO_REQUESTED: {
    label: "Action needed",
    title: "We need a little more information",
    icon: AlertCircle,
    tone: "from-orange-500 to-red-500",
    badge: "bg-orange-100 text-orange-800",
  },
  APPROVED: {
    label: "Approved",
    title: "Your store is ready",
    icon: CheckCircle2,
    tone: "from-emerald-500 to-green-600",
    badge: "bg-emerald-100 text-emerald-800",
  },
  REJECTED: {
    label: "Not approved",
    title: "Your application was not approved",
    icon: XCircle,
    tone: "from-slate-500 to-slate-700",
    badge: "bg-red-100 text-red-700",
  },
  SUSPENDED: {
    label: "Suspended",
    title: "Your seller account is suspended",
    icon: ShieldAlert,
    tone: "from-red-500 to-rose-600",
    badge: "bg-red-100 text-red-700",
  },
};

type StepState = "done" | "current" | "upcoming" | "attention" | "failed";

function buildSteps(app: SellerApplication) {
  const decided = app.status === "APPROVED" || app.status === "REJECTED";
  const decisionLabel =
    app.status === "APPROVED" ? "Approved" : app.status === "REJECTED" ? "Not approved" : "Decision";

  return [
    {
      key: "submitted",
      label: "Submitted",
      detail: formatDate(app.createdAt),
      state: "done" as StepState,
      icon: FileText,
    },
    {
      key: "review",
      label: app.status === "INFO_REQUESTED" ? "More info needed" : "Review",
      detail:
        app.status === "INFO_REQUESTED"
          ? formatDate(app.reviewedAt)
          : isAwaitingReview(app.status)
            ? "Usually 1–3 business days"
            : formatDate(app.reviewedAt),
      state: (app.status === "INFO_REQUESTED" ? "attention" : isAwaitingReview(app.status) ? "current" : "done") as StepState,
      icon: Search,
    },
    {
      key: "decision",
      label: decisionLabel,
      detail: decided ? formatDate(app.reviewedAt || app.updatedAt) : "",
      state: (app.status === "APPROVED" ? "done" : app.status === "REJECTED" ? "failed" : "upcoming") as StepState,
      icon: app.status === "REJECTED" ? XCircle : Store,
    },
  ];
}

const STEP_STYLES: Record<StepState, { dot: string; text: string }> = {
  done: { dot: "bg-emerald-500 text-white border-emerald-500", text: "text-slate-900" },
  current: { dot: "bg-white text-amber-600 border-amber-400 ring-4 ring-amber-100", text: "text-slate-900" },
  attention: { dot: "bg-orange-500 text-white border-orange-500 ring-4 ring-orange-100", text: "text-orange-700" },
  failed: { dot: "bg-red-500 text-white border-red-500", text: "text-red-700" },
  upcoming: { dot: "bg-white text-slate-300 border-slate-200", text: "text-slate-400" },
};

function Stepper({ app }: { app: SellerApplication }) {
  const steps = buildSteps(app);
  return (
    <ol className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-0" aria-label="Application progress">
      {steps.map((step, i) => {
        const style = STEP_STYLES[step.state];
        const Icon = step.state === "done" ? Check : step.icon;
        const last = i === steps.length - 1;
        return (
          <li key={step.key} className="relative flex sm:flex-col sm:items-center sm:flex-1 gap-3 sm:gap-2 sm:text-center">
            {/* connector */}
            {!last && (
              <span
                aria-hidden
                className={`hidden sm:block absolute top-5 left-[calc(50%+24px)] right-[calc(-50%+24px)] h-0.5 ${
                  step.state === "done" ? "bg-emerald-400" : "bg-slate-200"
                }`}
              />
            )}
            <span
              className={`relative z-10 h-10 w-10 shrink-0 rounded-full border-2 flex items-center justify-center ${style.dot}`}
            >
              {step.state === "current" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
            </span>
            <span>
              <span className={`block text-sm font-semibold ${style.text}`}>{step.label}</span>
              {step.detail && <span className="block text-xs text-slate-500 mt-0.5">{step.detail}</span>}
              <span className="sr-only">
                {step.state === "done" ? "(complete)" : step.state === "current" ? "(in progress)" : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────

export default function SellerStatusPage() {
  const site = useSite();
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const [sellerActive, setSellerActive] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.push(loginHref("/seller/status"));
  }, [isLoading, isAuthenticated, router]);

  const {
    data: application,
    isLoading: loadingApp,
    error,
    refetch,
    isFetching,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ["mySellerApplication"],
    queryFn: async () => {
      const res = await api.getMySellerApplication();
      if (!res.success) throw new Error(res.message || "Could not load your application");
      return (res.data?.application as SellerApplication | null) || null;
    },
    enabled: isAuthenticated,
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      isAwaitingReview((query.state.data as SellerApplication | null | undefined)?.status) ? POLL_MS : false,
  });

  // No application yet → start one
  useEffect(() => {
    if (!loadingApp && application === null && isAuthenticated) router.push("/seller/apply");
  }, [loadingApp, application, isAuthenticated, router]);

  // Approved → check whether the seller account is active or suspended
  useEffect(() => {
    if (application?.status !== "APPROVED") return;
    api
      .getSellerProfile()
      .then((res) => {
        if (res.success && res.data?.profile) setSellerActive(res.data.profile.isActive !== false);
      })
      .catch(() => setSellerActive(null));
  }, [application?.status]);

  if (isLoading || loadingApp || (!error && !application)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-slate-50" role="status" aria-label="Loading">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (error || !application) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center max-w-md w-full">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-900 mb-2">We couldn&apos;t load your application</h2>
          <p className="text-slate-600 mb-6">{(error as Error)?.message || "Please try again."}</p>
          <button
            onClick={() => refetch()}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-700 transition"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const suspended = application.status === "APPROVED" && sellerActive === false;
  const meta = STATUS_META[suspended ? "SUSPENDED" : application.status];
  const StatusIcon = meta.icon;
  const polling = isAwaitingReview(application.status);

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Hero */}
        <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
          <div className={`bg-gradient-to-r ${meta.tone} px-6 sm:px-8 py-8 text-white`}>
            <div className="flex items-start gap-4">
              <span className="h-14 w-14 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center shrink-0">
                <StatusIcon className="h-7 w-7" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
                  Seller application{application.storeName ? ` · ${application.storeName}` : ""}
                </p>
                <h1 className="text-2xl font-bold mt-1" aria-live="polite">{meta.title}</h1>
                <span className={`inline-block mt-3 px-3 py-1 rounded-full text-xs font-bold ${meta.badge}`}>
                  {meta.label}
                </span>
              </div>
            </div>
          </div>

          <div className="px-6 sm:px-8 py-8">
            <Stepper app={application} />
          </div>

          <div className="px-6 sm:px-8 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {polling
                ? `Checking for updates automatically · last checked ${formatTime(dataUpdatedAt)}`
                : `Last updated ${formatDate(application.updatedAt || application.createdAt)}`}
            </span>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:text-blue-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </section>

        {/* What happens next — depends on status */}
        {polling && (
          <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8">
            <h2 className="font-bold text-slate-900 mb-4">What happens next</h2>
            <ul className="space-y-4">
              {[
                { icon: Search, title: "We verify your details", text: "Our team checks your Ghana Card, business details and Mobile Money account." },
                { icon: Mail, title: "You get an email", text: "We'll email you as soon as a decision is made. This page also updates by itself." },
                { icon: Store, title: "Your store opens", text: "Once approved, you can list products and start receiving orders right away." },
              ].map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-3">
                  <span className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">{title}</span>
                    <span className="block text-sm text-slate-600">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-700">
                Continue shopping <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </section>
        )}

        {application.status === "INFO_REQUESTED" && (
          <section className="bg-orange-50 rounded-3xl border border-orange-200 p-6 sm:p-8">
            <h2 className="font-bold text-orange-900 mb-2">Message from our review team</h2>
            <p className="text-orange-800 whitespace-pre-line">
              {application.adminNotes || "We need more information to finish reviewing your application."}
            </p>
            <Link
              href="/seller/apply"
              className="mt-5 inline-flex items-center gap-2 bg-orange-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-orange-700 transition"
            >
              Update my application <ChevronRight className="h-4 w-4" />
            </Link>
            <p className="text-xs text-orange-700 mt-3">Your application goes back into the review queue as soon as you resubmit it.</p>
          </section>
        )}

        {application.status === "REJECTED" && (
          <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8">
            <h2 className="font-bold text-slate-900 mb-2">Why it wasn&apos;t approved</h2>
            <p className="text-slate-700 bg-red-50 border border-red-100 rounded-xl p-4 whitespace-pre-line">
              {application.rejectionReason || "Your application did not meet our seller requirements."}
            </p>
            <p className="text-sm text-slate-600 mt-4">
              You can fix the issue above and apply again. If you think this was a mistake, our support team can help.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/seller/apply"
                className="inline-flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-blue-700 transition"
              >
                <RefreshCw className="h-4 w-4" /> Apply again
              </Link>
              <Link
                href="/help#contact"
                className="inline-flex items-center gap-2 bg-white border border-slate-300 text-slate-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50 transition"
              >
                Contact support
              </Link>
            </div>
          </section>
        )}

        {application.status === "APPROVED" && suspended && (
          <section className="bg-red-50 rounded-3xl border border-red-200 p-6 sm:p-8">
            <h2 className="font-bold text-red-900 mb-2">Your dashboard and listings are paused</h2>
            <p className="text-red-800 text-sm">
              Access to your seller dashboard and product listings has been temporarily disabled. Please contact our
              support team to resolve any outstanding issues with your account.
            </p>
            <Link
              href="/help#contact"
              className="mt-5 inline-flex items-center gap-2 bg-red-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-red-700 transition"
            >
              Contact support <ChevronRight className="h-4 w-4" />
            </Link>
          </section>
        )}

        {application.status === "APPROVED" && !suspended && (
          <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8">
            <h2 className="font-bold text-slate-900 mb-1">Welcome to {site.name}!</h2>
            <p className="text-sm text-slate-600 mb-5">Here&apos;s how to get your first sale.</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { href: "/seller/dashboard/products/new", icon: PackagePlus, title: "Add a product", text: "Photos, price and stock" },
                { href: "/seller/dashboard/settings", icon: Settings, title: "Set up your store", text: "Description and contact details" },
                { href: "/seller/dashboard/payouts", icon: Wallet, title: "Check payouts", text: "Where your earnings go" },
              ].map(({ href, icon: Icon, title, text }) => (
                <Link
                  key={href}
                  href={href}
                  className="group rounded-2xl border border-slate-200 p-4 hover:border-blue-300 hover:shadow-sm transition"
                >
                  <Icon className="h-5 w-5 text-blue-600 mb-2" />
                  <span className="block text-sm font-semibold text-slate-900">{title}</span>
                  <span className="block text-xs text-slate-500">{text}</span>
                </Link>
              ))}
            </div>
            <Link
              href="/seller/dashboard"
              className="mt-6 inline-flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-blue-700 transition"
            >
              Go to my dashboard <ChevronRight className="h-5 w-5" />
            </Link>
          </section>
        )}

        {/* Application summary */}
        <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8">
          <h2 className="font-bold text-slate-900 mb-4">Application details</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            {[
              ["Store name", application.storeName],
              ["Business type", application.businessType === "BUSINESS" ? "Registered business" : application.businessType ? "Individual" : undefined],
              ["Region", application.ghanaRegion],
              ["Submitted", formatDate(application.createdAt)],
              ["Reference", application.id.slice(-8).toUpperCase()],
            ]
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="flex justify-between sm:block border-b border-slate-100 pb-2 sm:border-0 sm:pb-0">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="font-medium text-slate-900">{value}</dd>
                </div>
              ))}
          </dl>
        </section>

        <p className="text-center text-xs text-slate-500">
          Questions about your application?{" "}
          <Link href="/help#contact" className="text-blue-600 hover:underline">Contact support</Link>
          {" "}and quote your reference number.
        </p>
      </div>
    </div>
  );
}

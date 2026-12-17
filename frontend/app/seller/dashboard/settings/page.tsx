"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Circle, Loader2, PauseCircle, SlidersHorizontal, Store, User as UserIcon, Wallet } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import type { User } from "@/types";
import type { SellerProfile } from "@/types/seller";
import AccountSection from "./AccountSection";
import PayoutSection from "./PayoutSection";
import PreferencesSection from "./PreferencesSection";
import StoreSection from "./StoreSection";
import { Card, buttonSecondary } from "./ui";
import { useStore } from "./useStore";

const TABS = [
  { id: "store", label: "Store", icon: Store },
  { id: "payouts", label: "Payouts", icon: Wallet },
  { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
  { id: "account", label: "Account", icon: UserIcon },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function SellerSettingsPage() {
  // The open tab is in the address, which isn't known until the page is in the browser.
  return (
    <Suspense>
      <Settings />
    </Suspense>
  );
}

function Settings() {
  const { user } = useAuth();
  const { data, error, isPending, refetch, isFetching } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const wanted = useSearchParams().get("tab");
  const tab: Tab = TABS.find((t) => t.id === wanted)?.id ?? "store";
  const open = (id: Tab) => router.replace(id === "store" ? pathname : `${pathname}?tab=${id}`, { scroll: false });

  if (isPending || !user) {
    return <div className="h-96 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div>;
  }
  if (!data) {
    return (
      <Card title="Your settings didn't load" description={error?.message} className="max-w-lg mx-auto">
        <button type="button" onClick={() => refetch()} disabled={isFetching} className={buttonSecondary}>Try again</button>
      </Card>
    );
  }

  const { profile, hasPassword } = data;
  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
      <p className="text-slate-500">Your store, payouts and account</p>

      {profile.isPaused && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="flex items-center gap-2"><PauseCircle className="h-5 w-5 shrink-0" /> Your store is paused, so shoppers can&apos;t see your products.</span>
          {tab !== "preferences" && <button type="button" onClick={() => open("preferences")} className="font-semibold underline">Reopen store</button>}
        </div>
      )}

      <div className="mt-6 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8">
        <div
          role="tablist"
          aria-label="Settings"
          className="flex gap-1 overflow-x-auto border-b border-slate-200 mb-6 lg:mb-0 lg:flex-col lg:border-0 lg:sticky lg:top-24 lg:self-start"
          onKeyDown={(e) => {
            const step = ["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const next = TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length].id;
            open(next);
            document.getElementById(`tab-${next}`)?.focus();
          }}
        >
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => open(id)}
              className={cn(
                "flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition lg:gap-3 lg:rounded-lg lg:border-0",
                tab === id ? "border-blue-600 text-blue-600 lg:bg-blue-50" : "border-transparent text-slate-600 hover:text-slate-900 lg:hover:bg-slate-100",
              )}
            >
              <Icon className="hidden h-4 w-4 sm:block" /> {label}
            </button>
          ))}
        </div>

        <div className="min-w-0">
          <SetupList profile={profile} user={user} onOpen={open} />
          {/* All four stay on the page, so switching tabs never loses something half typed. */}
          <Panel id="store" tab={tab}><StoreSection profile={profile} /></Panel>
          <Panel id="payouts" tab={tab}><PayoutSection profile={profile} hasPassword={hasPassword} /></Panel>
          <Panel id="preferences" tab={tab}><PreferencesSection profile={profile} /></Panel>
          <Panel id="account" tab={tab}><AccountSection user={user} hasPassword={hasPassword} /></Panel>
        </div>
      </div>
    </div>
  );
}

function Panel({ id, tab, children }: { id: Tab; tab: Tab; children: React.ReactNode }) {
  return <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={tab !== id}>{children}</div>;
}

/** What's left to set up; gone once everything is done. */
function SetupList({ profile, user, onOpen }: { profile: SellerProfile; user: User; onOpen: (tab: Tab) => void }) {
  const steps: { label: string; done: boolean; tab: Tab }[] = [
    { label: "Add a logo", done: !!profile.logoUrl, tab: "store" },
    { label: "Describe your store", done: !!profile.description, tab: "store" },
    { label: "Add a payout account", done: !!profile.mobileMoneyNumber && !!profile.mobileMoneyProvider, tab: "payouts" },
    { label: "Verify your phone", done: !!user.phoneVerified, tab: "account" },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <section aria-label="Finish setting up" className="mb-6 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:p-5">
      <p className="text-sm font-semibold text-slate-900">Finish setting up your store: {done} of {steps.length} done</p>
      <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2 text-sm">
            {step.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" /> : <Circle className="h-4 w-4 shrink-0 text-slate-400" />}
            {step.done
              ? <span className="text-slate-500">{step.label}</span>
              : <button type="button" onClick={() => onOpen(step.tab)} className="font-medium text-blue-700 hover:underline">{step.label}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

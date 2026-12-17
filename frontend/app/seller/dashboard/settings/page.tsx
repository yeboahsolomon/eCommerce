"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { PauseCircle, SlidersHorizontal, Store, User as UserIcon, Wallet } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import AccountSection from "./AccountSection";
import PayoutSection from "./PayoutSection";
import PreferencesSection from "./PreferencesSection";
import StoreSection from "./StoreSection";
import SetupList from "@/components/seller/SetupList";
import { LoadError, Loading, PageHeader } from "@/components/seller/ui";
import { useStore } from "@/components/seller/useStore";

const TABS = [
  { id: "store", label: "Store", icon: Store },
  { id: "payouts", label: "Payouts", icon: Wallet },
  { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
  { id: "account", label: "Account", icon: UserIcon },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function SellerSettingsPage() {
  const { user } = useAuth();
  const { data, isPending, refetch } = useStore();
  const pathname = usePathname();
  const wanted = useSearchParams().get("tab");
  const tab: Tab = TABS.find((t) => t.id === wanted)?.id ?? "store";
  const open = (id: Tab) => window.history.replaceState(null, "", id === "store" ? pathname : `${pathname}?tab=${id}`);

  if (isPending || !user) return <Loading />;
  if (!data) return <LoadError what="your settings" onRetry={refetch} />;

  const { profile, hasPassword } = data;
  return (
    <div>
      <PageHeader title="Settings" description="Your store, payouts and account" />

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
          <div className="mb-6 empty:hidden"><SetupList /></div>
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


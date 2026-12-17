"use client";

import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { DASHBOARD } from "./nav";
import { useStore } from "./useStore";

/** What's left to set up in a store; gone once everything is done. */
export default function SetupList({ productCount }: { productCount?: number }) {
  const { user } = useAuth();
  const profile = useStore().data?.profile;
  if (!user || !profile) return null;

  const settings = (tab: string) => `${DASHBOARD}/settings${tab === "store" ? "" : `?tab=${tab}`}`;
  const steps = [
    ...(productCount === undefined ? [] : [{ label: "Add your first product", done: productCount > 0, href: `${DASHBOARD}/products/new` }]),
    { label: "Add a logo", done: !!profile.logoUrl, href: settings("store") },
    { label: "Describe your store", done: !!profile.description, href: settings("store") },
    { label: "Add a payout account", done: !!profile.mobileMoneyNumber && !!profile.mobileMoneyProvider, href: settings("payouts") },
    { label: "Verify your phone", done: !!user.phoneVerified, href: settings("account") },
  ];
  const done = steps.filter((step) => step.done).length;
  if (done === steps.length) return null;

  return (
    <section aria-label="Finish setting up" className="@container rounded-xl border border-blue-200 bg-blue-50 p-4 sm:p-5">
      <p className="text-sm font-semibold text-slate-900">Finish setting up your store: {done} of {steps.length} done</p>
      <ul className="mt-2 grid gap-x-6 @md:grid-cols-2">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2 text-sm">
            {step.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700" /> : <Circle className="h-4 w-4 shrink-0 text-slate-500" />}
            {step.done
              ? <span className="py-1.5 text-slate-600">{step.label}</span>
              : <Link href={step.href} className="flex-1 py-1.5 font-medium text-blue-700 hover:underline">{step.label}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}

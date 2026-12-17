"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { DASHBOARD } from "@/components/seller/nav";
import { panelClass } from "@/components/seller/ui";
import { formatPesewas } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SellerOverview } from "@/types/seller";

const SalesChart = dynamic(() => import("./SalesChart"), { ssr: false, loading: () => <div className="h-72" /> });

/** Days; the first is what the page opens with. */
export const PERIODS = ["30", "7", "90"] as const;
type Period = (typeof PERIODS)[number];

export default function SalesPanel({ data, period, onPeriod, refreshing }: {
  data: SellerOverview;
  period: Period;
  onPeriod: (period: Period) => void;
  refreshing: boolean;
}) {
  const { sales, orders, averageOrderInPesewas, rating, wallet } = data;
  return (
    <section aria-labelledby="sales-title" className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-6">
        <h2 id="sales-title" className="font-semibold text-slate-900">Your sales</h2>
        <div role="group" aria-label="Period" className="flex rounded-lg border border-slate-300 p-0.5">
          {(["7", "30", "90"] as const).map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={days === period}
              onClick={() => onPeriod(days)}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium", days === period ? "bg-blue-950 text-white" : "text-slate-700 hover:bg-slate-100")}
            >
              {days} days
            </button>
          ))}
        </div>
      </div>

      <div className={cn("transition-opacity", refreshing && "opacity-50")}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 pt-5 sm:px-6 lg:grid-cols-[1.4fr_1.2fr_1fr_1fr_1fr]">
          <Figure label="Sales" large>{formatPesewas(sales.totalInPesewas)}<Change percent={sales.change} days={data.days} /></Figure>
          <Figure label="Orders" large>{orders.total}<Change percent={orders.change} days={data.days} /></Figure>
          <Figure label="Average order">{orders.total ? formatPesewas(averageOrderInPesewas) : "None yet"}</Figure>
          <Figure label="Store rating">{rating.count ? `${rating.average.toFixed(1)} of 5 (${rating.count})` : "None yet"}</Figure>
          <Figure label="Ready to withdraw">
            <Link href={`${DASHBOARD}/payouts`} className="text-blue-700 underline-offset-2 hover:underline">{formatPesewas(wallet.availableInPesewas)}</Link>
          </Figure>
        </dl>
        <SalesChart series={data.series} />
      </div>
    </section>
  );
}

function Figure({ label, large, children }: { label: string; large?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className={cn("mt-1 break-words font-semibold text-slate-900", large ? "text-2xl tracking-tight" : "text-base lg:pt-1.5")}>{children}</dd>
    </div>
  );
}

/** In words, so it doesn't rest on the colour alone. */
function Change({ percent, days }: { percent: number | null; days: number }) {
  if (percent === null) return null;
  const Icon = percent < 0 ? ArrowDown : ArrowUp;
  return (
    <span className={cn("mt-1 flex items-center gap-1 text-xs font-medium tracking-normal", percent > 0 ? "text-green-700" : percent < 0 ? "text-red-700" : "text-slate-600")}>
      {percent !== 0 && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {percent === 0 ? "Same as" : `${Math.abs(percent)}% ${percent > 0 ? "more" : "less"} than`} the {days} days before
    </span>
  );
}

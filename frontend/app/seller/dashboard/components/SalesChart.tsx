"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatPesewas } from "@/lib/money";
import type { SellerOverview } from "@/types/seller";

type Day = SellerOverview["series"][number];

// The dates are whole days in Ghana's time (UTC), wherever the browser is.
const dayLabel = (date: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

const axisMoney = (pesewas: number) =>
  `₵${(pesewas / 100).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 })}`;

const tick = { fill: "#475569", fontSize: 12 };

/** Sales per day, as bars: each day stands on its own, and many days have none. */
export default function SalesChart({ series }: { series: Day[] }) {
  if (series.every((day) => day.orders === 0)) {
    return <p className="px-6 pb-14 pt-12 text-center text-sm text-slate-600">No sales in this period. They will be drawn here, day by day.</p>;
  }
  return (
    <div className="px-2 pb-4 pt-6 sm:px-4">
      <div className="h-52 sm:h-64" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
          <BarChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis dataKey="date" tickFormatter={(date: string) => dayLabel(date)} axisLine={false} tickLine={false} tick={tick} tickMargin={10} minTickGap={32} />
            <YAxis tickFormatter={axisMoney} axisLine={false} tickLine={false} tick={tick} width={60} />
            <Tooltip
              cursor={{ fill: "#f1f5f9" }}
              content={({ active, payload }) => (active && payload?.[0] ? <DayTooltip day={payload[0].payload as Day} /> : null)}
            />
            <Bar dataKey="salesInPesewas" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* The same numbers for people who can't see the chart */}
      <table className="sr-only">
        <caption>Sales per day</caption>
        <thead><tr><th>Day</th><th>Sales</th><th>Orders</th></tr></thead>
        <tbody>
          {series.filter((day) => day.orders > 0).map((day) => (
            <tr key={day.date}><td>{dayLabel(day.date)}</td><td>{formatPesewas(day.salesInPesewas)}</td><td>{day.orders}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DayTooltip({ day }: { day: Day }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md">
      <p className="text-slate-600">{dayLabel(day.date, { weekday: "long", day: "numeric", month: "long" })}</p>
      <p className="font-semibold text-slate-900">{formatPesewas(day.salesInPesewas)}</p>
      <p className="text-slate-600">{day.orders} {day.orders === 1 ? "order" : "orders"}</p>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import type { SalesChartPoint } from "@/types/admin";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts";

export type ChartView = "daily" | "weekly" | "monthly";

export interface SalesDataPoint {
  date: string;
  revenue: number;
}

const DAILY_POINTS = 14;

/** Group daily sales (YYYY-MM-DD, oldest first) into the chosen view. */
function bucket(points: SalesChartPoint[], view: ChartView): SalesDataPoint[] {
  if (view === "daily") {
    return points.slice(-DAILY_POINTS).map((p) => ({
      date: new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      revenue: p.revenue,
    }));
  }

  const groups = new Map<string, number>();
  for (const p of points) {
    const d = new Date(p.date);
    let key: string;
    if (view === "monthly") {
      key = d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
    } else {
      // Week starting Monday
      const monday = new Date(d);
      monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      key = `w/c ${monday.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
    }
    groups.set(key, (groups.get(key) ?? 0) + p.revenue);
  }
  return [...groups].map(([date, revenue]) => ({ date, revenue: Math.round(revenue * 100) / 100 }));
}

export default function RevenueLineChart({ data: daily }: { data: SalesChartPoint[] }) {
  const [view, setView] = useState<ChartView>("daily");

  const data = useMemo(() => bucket(daily, view), [daily, view]);

  return (
    <div className="h-full flex flex-col">
      <div className="flex justify-end mb-2">
        <div className="flex bg-slate-900/50 rounded-lg p-1 border border-slate-700">
          {(["daily", "weekly", "monthly"] as ChartView[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                view === v ? "bg-slate-700 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
          <LineChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
            <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} dy={10} />
            <YAxis stroke="#64748b" tick={{ fontSize: 11 }} tickFormatter={(v) => `₵${v}`} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "8px", color: "#fff" }}
              formatter={(v) => [`₵${Number(v).toLocaleString(undefined, { minimumFractionDigits: 2 })}`, "Revenue"]}
              labelStyle={{ color: "#94a3b8", marginBottom: "4px" }}
            />
            <Line 
              type="monotone" 
              dataKey="revenue" 
              stroke="#4ade80" 
              strokeWidth={3} 
              dot={{ r: 4, fill: "#4ade80", strokeWidth: 0 }} 
              activeDot={{ r: 6, fill: "#22c55e", stroke: "#fff", strokeWidth: 2 }}
              animationDuration={1500}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

"use client";

import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend
} from "recharts";
import type { OrdersByStatus } from "@/types/admin";
import { orderStatusColor, orderStatusLabel } from "@/lib/order-status-colors";

export interface OrderStatusData {
  name: string;
  value: number;
  color: string;
}


export default function OrderStatusPieChart({ data }: { data: OrdersByStatus[] }) {
  const chartData: OrderStatusData[] = data
    .filter((d) => d.count > 0)
    .map((d) => ({ name: orderStatusLabel(d.status), value: d.count, color: orderStatusColor(d.status) }));

  if (chartData.length === 0) {
    return <div className="h-full flex items-center justify-center text-slate-500">No orders yet</div>;
  }

  return (
    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
      <PieChart>
        <Pie
          data={chartData}
          dataKey="value"
          nameKey="name"
          cx="50%"
          cy="45%"
          outerRadius={80}
          innerRadius={60}
          paddingAngle={5}
          animationDuration={1500}
        >
          {chartData.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.color} stroke="transparent" />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "8px", color: "#fff", padding: "8px" }}
          itemStyle={{ color: "#fff", fontSize: "14px" }}
        />
        <Legend 
          verticalAlign="bottom" 
          height={36}
          iconType="circle"
          wrapperStyle={{ fontSize: "12px", color: "#cbd5e1", paddingTop: "10px" }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

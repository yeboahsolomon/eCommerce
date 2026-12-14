"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminQueries } from "@/lib/admin-queries";
import { CardSkeleton, FetchingBar, QueryErrorBanner } from "@/components/admin/AdminUI";
import {
TrendingUp
} from "lucide-react";
import dynamic from "next/dynamic";
import { orderStatusColor, orderStatusLabel } from "@/lib/order-status-colors";

const DualAxisLineChart = dynamic(() => import("@/components/admin/charts/DualAxisLineChart"), { ssr: false });
const OrderStatusPieChart = dynamic(() => import("@/components/admin/charts/OrderStatusPieChart"), { ssr: false });
const TopCategoriesBarChart = dynamic(() => import("@/components/admin/charts/TopCategoriesBarChart"), { ssr: false });
const SalesByRegionBarChart = dynamic(() => import("@/components/admin/charts/SalesByRegionBarChart"), { ssr: false });

export default function AdminAnalyticsPage() {
  const [period, setPeriod] = useState("30d");
  // Only the sales chart depends on the period; changing it keeps the
  // other charts as they are and shows the old sales line until the new one arrives.
  const salesQuery = useQuery(adminQueries.salesChart(period));
  const statusQuery = useQuery(adminQueries.ordersByStatus());
  const categoriesQuery = useQuery(adminQueries.topCategories(8));
  const regionQuery = useQuery(adminQueries.salesByRegion());

  const salesChart = salesQuery.data?.chartData ?? [];
  const ordersByStatus = statusQuery.data ?? [];
  const topCategories = categoriesQuery.data ?? [];
  const salesByRegion = regionQuery.data ?? [];
  const failed = [salesQuery, statusQuery, categoriesQuery, regionQuery].find((q) => q.isError);

  // Compute summary metrics from chart data
  const totalRevenue = salesChart.reduce((sum, d) => sum + d.revenue, 0);
  const totalOrders = salesChart.reduce((sum, d) => sum + d.orders, 0);
  const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  const periodLabels: Record<string, string> = { "7d": "7 Days", "30d": "30 Days", "90d": "90 Days" };

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Analytics</h1>
          <p className="text-slate-400 text-sm mt-1">Platform performance insights</p>
        </div>
        <div className="flex bg-slate-800 border border-slate-700 rounded-lg overflow-hidden" role="group" aria-label="Period">
          {["7d", "30d", "90d"].map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={`px-4 py-2 text-sm font-medium transition ${
                period === p
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white hover:bg-slate-700"
              }`}
            >
              {periodLabels[p]}
            </button>
          ))}
        </div>
      </div>

      {failed && <QueryErrorBanner error={failed.error} onRetry={() => failed.refetch()} />}

      {/* Summary Cards */}
      <div className={`grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 transition-opacity ${salesQuery.isPlaceholderData || salesQuery.isPending ? "opacity-60" : ""}`}>
        <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-5">
          <p className="text-xs text-slate-500 mb-1">Revenue ({periodLabels[period]})</p>
          <p className="text-2xl font-bold text-white">₵{totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
        </div>
        <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-5">
          <p className="text-xs text-slate-500 mb-1">Orders ({periodLabels[period]})</p>
          <p className="text-2xl font-bold text-white">{totalOrders.toLocaleString()}</p>
        </div>
        <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-5">
          <p className="text-xs text-slate-500 mb-1">Avg Order Value</p>
          <p className="text-2xl font-bold text-white">₵{avgOrderValue.toFixed(2)}</p>
        </div>
      </div>

      {/* Sales Over Time */}
      <div className="bg-slate-800 rounded-xl border border-slate-700/50 overflow-hidden mb-6">
        <FetchingBar active={salesQuery.isFetching} />
        <div className="p-5">
        <h2 className="font-semibold text-white mb-4 flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-blue-400" />
          Revenue Over Time
        </h2>
        <div className="h-80">
          {salesQuery.isPending ? (
            <CardSkeleton className="h-full" />
          ) : salesChart.some((d) => d.orders > 0) ? (
            <DualAxisLineChart data={salesChart} />
          ) : (
            <div className="h-full flex items-center justify-center text-slate-500">No sales in this period</div>
          )}
        </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Orders by Status */}
        <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-5">
          <h2 className="font-semibold text-white mb-4">Orders by Status</h2>
          <div className="h-64">
            {statusQuery.isPending ? (
              <CardSkeleton className="h-full" />
            ) : ordersByStatus.length > 0 ? (
              <OrderStatusPieChart data={ordersByStatus} />
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500">No data</div>
            )}
          </div>
          {/* Legend */}
          <div className="flex flex-wrap gap-3 mt-3 justify-center">
            {ordersByStatus.map((item) => (
              <div key={item.status} className="flex items-center gap-1.5 text-xs text-slate-400">
                <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: orderStatusColor(item.status) }} />
                {orderStatusLabel(item.status)}: {item.count}
              </div>
            ))}
          </div>
        </div>

        {/* Top Categories */}
        <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-5">
          <h2 className="font-semibold text-white mb-4">Top Selling Categories</h2>
          <div className="h-64">
            {categoriesQuery.isPending ? (
              <CardSkeleton className="h-full" />
            ) : topCategories.length > 0 ? (
              <TopCategoriesBarChart data={topCategories} />
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500">No data</div>
            )}
          </div>
        </div>
      </div>

      {/* Sales by Region */}
      <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-5">
        <h2 className="font-semibold text-white mb-4">Sales by Region</h2>
        <div className="h-72">
          {regionQuery.isPending ? (
            <CardSkeleton className="h-full" />
          ) : salesByRegion.length > 0 ? (
              <SalesByRegionBarChart data={salesByRegion} />
          ) : (
            <div className="h-full flex items-center justify-center text-slate-500">No region data yet</div>
          )}
        </div>
      </div>
    </div>
  );
}

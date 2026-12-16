"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, ExternalLink, Package, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { adminQueries, useDebouncedValue, useResetPageOn } from "@/lib/admin-queries";
import { orderStatusLabel } from "@/lib/order-status-colors";
import { AdminPagination, FetchingBar, QueryErrorBanner, TableSkeleton } from "@/components/admin/AdminUI";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import UrlFilters from "@/components/admin/UrlFilters";
import type { AdminOrderSummary as Order } from "@/types/admin";

const statusColors: Record<string, string> = {
  PENDING: "text-yellow-400",
  PAYMENT_PENDING: "text-slate-300",
  CONFIRMED: "text-blue-400",
  PROCESSING: "text-purple-400",
  SHIPPED: "text-indigo-400",
  OUT_FOR_DELIVERY: "text-violet-400",
  DELIVERED: "text-green-400",
  CANCELLED: "text-red-400",
  REFUNDED: "text-pink-400",
  FAILED: "text-red-500",
};

// Every order status, in the order an order moves through them (for filtering).
const statusOptions = [
  "PENDING",
  "PAYMENT_PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
  "REFUNDED",
  "FAILED",
];

// Cancelling and refunding are done by each seller from the seller dashboard
// (that refunds the customer and restores stock), so admins can't pick them,
// and an order the sellers have closed can't be changed here.
const CLOSED_STATUSES = new Set(["CANCELLED", "REFUNDED"]);
const adminStatusOptions = statusOptions.filter((s) => !CLOSED_STATUSES.has(s));

// Changes with lasting effects are confirmed first; the rest apply at once.
// What each one does on the server, in admin-order.service.ts:
const CONFIRM_STATUSES: Record<string, string> = {
  DELIVERED: "This releases the sellers' earnings for this order into their withdrawable balance, and can't be undone.",
  FAILED: "This only changes the status: no refund is issued and stock isn't put back.",
};

/** Not a status: the orders our risk check flagged that are still open. */
const FLAGGED = "FLAGGED";

const PAGE_SIZE = 20;

function AdminOrders({ initialSearch, initialStatus }: { initialSearch: string; initialStatus: string }) {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(1);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [pendingChange, setPendingChange] = useState<{ order: Order; status: string } | null>(null);

  const debouncedSearch = useDebouncedValue(searchQuery.trim());
  useResetPageOn(`${statusFilter}|${debouncedSearch}`, setPage);

  // Filtering, searching and paging happen on the server, so every order is reachable.
  const ordersQuery = useQuery(
    adminQueries.orders({
      page,
      limit: PAGE_SIZE,
      status: statusFilter || undefined,
      search: debouncedSearch || undefined,
    })
  );
  const orders = ordersQuery.data?.orders ?? [];
  const pagination = ordersQuery.data?.pagination;

  const applyStatus = async (order: Order, newStatus: string) => {
    setPendingChange(null);
    setUpdatingId(order.id);
    try {
      const res = await api.updateAdminOrderStatus(order.id, newStatus);
      if (!res.success) {
        toast.error(res.message || "Failed to update status");
        return;
      }
      toast.success(`Order #${order.orderNumber} is now ${orderStatusLabel(newStatus).toLowerCase()}`);
      void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "analytics"] });
    } catch {
      toast.error("Failed to update status");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleStatusChange = (order: Order, newStatus: string) => {
    if (newStatus === order.status) return;
    if (CONFIRM_STATUSES[newStatus]) {
      setPendingChange({ order, status: newStatus });
    } else {
      void applyStatus(order, newStatus);
    }
  };

  const hasFilters = !!(statusFilter || searchQuery);

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Orders</h1>
        <p className="text-slate-400 text-sm">
          {pagination
            ? `${pagination.total.toLocaleString()} ${hasFilters ? "matching" : "total"} order${pagination.total === 1 ? "" : "s"}`
            : "Loading orders…"}
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="search"
            placeholder="Order number, customer name or email"
            aria-label="Search orders"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All statuses</option>
          <option value={FLAGGED}>Flagged for review</option>
          {statusOptions.map((status) => (
            <option key={status} value={status}>
              {orderStatusLabel(status)}
            </option>
          ))}
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("");
            }}
            className="text-sm text-blue-400 hover:text-blue-300"
          >
            Clear filters
          </button>
        )}
      </div>

      {ordersQuery.isError && <QueryErrorBanner error={ordersQuery.error} onRetry={() => ordersQuery.refetch()} />}

      {/* Orders Table */}
      <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
        <FetchingBar active={ordersQuery.isFetching && !ordersQuery.isPending} />
        {ordersQuery.isPending ? (
          <TableSkeleton cols={7} />
        ) : orders.length === 0 ? (
          <div className="text-center py-12">
            <Package className="h-10 w-10 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400">{hasFilters ? "No orders match these filters" : "No orders yet"}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-700/50">
                <tr>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Order</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Customer</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Date</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Items</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Total</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Status</th>
                  <th className="text-right py-3 px-4 text-slate-400 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-t border-slate-700/50 hover:bg-slate-700/30 transition">
                    <td className="py-3 px-4 font-medium text-white whitespace-nowrap">
                      <Link href={`/admin/orders/${order.id}`} className="hover:text-blue-400">#{order.orderNumber}</Link>
                      {order.riskReason && (
                        <p className="max-w-[200px] whitespace-normal text-xs font-normal text-amber-400">{order.riskReason}</p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-white">{order.customerName || "N/A"}</p>
                      <p className="text-xs text-slate-500">{order.customerEmail}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                      {new Date(order.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{order.itemCount}</td>
                    <td className="py-3 px-4 text-white font-medium whitespace-nowrap">
                      ₵{((order.totalInPesewas || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4">
                      {CLOSED_STATUSES.has(order.status) ? (
                        <span
                          className={`px-2 py-1 rounded text-xs font-medium bg-slate-700/60 ${statusColors[order.status] || "text-slate-400"}`}
                          title={`${orderStatusLabel(order.status)} by the seller`}
                        >
                          {orderStatusLabel(order.status)}
                        </span>
                      ) : (
                      <div className="flex items-center gap-2">
                        <select
                          value={order.status}
                          onChange={(e) => handleStatusChange(order, e.target.value)}
                          disabled={updatingId === order.id}
                          aria-label={`Status of order ${order.orderNumber}`}
                          className={`px-2 py-1 rounded text-xs font-medium border-0 cursor-pointer bg-slate-700 disabled:opacity-50 ${statusColors[order.status] || "text-slate-400"}`}
                        >
                          {adminStatusOptions.map((status) => (
                            <option key={status} value={status} className="bg-slate-800 text-white">
                              {orderStatusLabel(status)}
                            </option>
                          ))}
                        </select>
                        {updatingId === order.id && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
                      </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end">
                        <Link
                          href={`/track/${encodeURIComponent(order.orderNumber)}`}
                          target="_blank"
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs text-slate-400 hover:text-blue-400 hover:bg-blue-500/10 rounded-lg transition"
                          title="Open the public tracking page in a new tab"
                        >
                          Track <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && (
          <AdminPagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={setPage} />
        )}
      </div>

      <ConfirmationModal
        isOpen={!!pendingChange}
        title={`Mark order as ${pendingChange ? orderStatusLabel(pendingChange.status).toLowerCase() : ""}?`}
        message={
          pendingChange
            ? `Order #${pendingChange.order.orderNumber} (${pendingChange.order.customerName || pendingChange.order.customerEmail}) will be marked ${orderStatusLabel(pendingChange.status).toLowerCase()}. ${CONFIRM_STATUSES[pendingChange.status]}`
            : ""
        }
        confirmLabel="Change status"
        onConfirm={() => pendingChange && applyStatus(pendingChange.order, pendingChange.status)}
        onCancel={() => setPendingChange(null)}
        isDangerous={pendingChange?.status !== "DELIVERED"}
      />
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <UrlFilters>
      {(params) => {
        const status = params.get("status") ?? "";
        return (
          <AdminOrders
            initialSearch={params.get("search") ?? ""}
            initialStatus={status === FLAGGED || statusOptions.includes(status) ? status : ""}
          />
        );
      }}
    </UrlFilters>
  );
}

"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminQueries } from "@/lib/admin-queries";
import { AdminPagination, FetchingBar, QueryErrorBanner, TableSkeleton } from "@/components/admin/AdminUI";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import UrlFilters from "@/components/admin/UrlFilters";
import { api } from "@/lib/api";
import type { AdminPayout } from "@/types/admin";
import {
Wallet,Filter,BadgeCheck,
CheckCircle2,
XCircle,
Loader2
} from "lucide-react";
import { toast } from "sonner";

function AdminPayouts({ initialStatus }: { initialStatus: string }) {
  const queryClient = useQueryClient();
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(1);
  const [toApprove, setToApprove] = useState<AdminPayout | null>(null);
  const [toCancel, setToCancel] = useState<AdminPayout | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const payoutsQuery = useQuery(adminQueries.payouts({ page, limit: 20, status: statusFilter || undefined }));
  const payouts = payoutsQuery.data?.payouts ?? [];
  const totalPages = payoutsQuery.data?.pagination?.pages ?? 1;
  const total = payoutsQuery.data?.pagination?.total ?? 0;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "payouts"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "badges"] });
  };

  const handleApprove = async (payout: AdminPayout) => {
    setToApprove(null);
    setActionLoading(payout.id);
    try {
      const res = await api.approvePayout(payout.id);
      if (res.success) {
        toast.success(`Payout to ${payout.businessName} approved and transfer initiated.`);
      } else {
        toast.error(res.message || "Failed to approve payout");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      refresh(); // also after a failure: the payout may have changed status
      setActionLoading(null);
    }
  };

  const handleCancel = async (payout: AdminPayout, reason: string) => {
    setToCancel(null);
    setCancelReason("");
    setActionLoading(payout.id);
    try {
      const res = await api.cancelPayout(payout.id, reason || undefined);
      if (res.success) {
        toast.success(`Payout to ${payout.businessName} cancelled.`);
      } else {
        toast.error(res.message || "Failed to cancel payout");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      refresh(); // also after a failure: the payout may have changed status
      setActionLoading(null);
    }
  };

  const statusColors: Record<string, string> = {
    PENDING: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
    PROCESSING: "bg-blue-500/10 text-blue-500 border-blue-500/20",
    PAID: "bg-green-500/10 text-green-500 border-green-500/20",
    FAILED: "bg-red-500/10 text-red-500 border-red-500/20",
    CANCELLED: "bg-slate-500/10 text-slate-400 border-slate-500/20",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Payout Requests</h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage and approve seller withdrawals{payoutsQuery.data ? ` · ${total.toLocaleString()} total` : ""}.
          </p>
        </div>
        
        <div className="flex items-center gap-3">
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="appearance-none bg-slate-800 border border-slate-700 text-sm text-white rounded-lg pl-4 pr-10 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="PROCESSING">Processing</option>
              <option value="PAID">Paid</option>
              <option value="FAILED">Failed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <Filter className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>
      </div>

      {payoutsQuery.isError && <QueryErrorBanner error={payoutsQuery.error} onRetry={() => payoutsQuery.refetch()} />}

      <div className="bg-slate-800/50 rounded-xl border border-slate-700 overflow-hidden">
        <FetchingBar active={payoutsQuery.isFetching && !payoutsQuery.isPending} />
        {payoutsQuery.isPending ? (
          <TableSkeleton cols={6} />
        ) : payouts.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-slate-400">
            <Wallet className="w-12 h-12 mb-3 text-slate-600" />
            <p>No payout requests found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-800 border-b border-slate-700 text-xs uppercase tracking-wider text-slate-400 font-medium">
                  <th className="px-6 py-4">Seller</th>
                  <th className="px-6 py-4">Amount</th>
                  <th className="px-6 py-4">Destination</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Date</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {payouts.map((payout) => (
                  <tr key={payout.id} className="hover:bg-slate-800/80 transition group">
                    <td className="px-6 py-4">
                      <div>
                        <p className="text-sm font-medium text-white">{payout.businessName}</p>
                        <p className="text-xs text-slate-400">{payout.sellerName}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-sm font-bold text-white transition">
                        ₵{(payout.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </p>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white bg-slate-700 px-2 py-1 rounded">
                          {payout.destinationNetwork}
                        </span>
                        <div>
                          <p className="text-sm font-medium text-slate-300">{payout.destinationNumber}</p>
                          <p className="text-[10px] text-slate-500 truncate max-w-[120px]" title={payout.destinationName ?? undefined}>
                            {payout.destinationName}
                          </p>
                          {payout.destinationVerified ? (
                            <p className="flex items-center gap-1 text-[10px] font-medium text-emerald-400">
                              <BadgeCheck className="h-3 w-3" aria-hidden="true" /> Name confirmed by Paystack
                            </p>
                          ) : (
                            <p className="text-[10px] font-medium text-amber-400">Name not confirmed</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${statusColors[payout.status] ?? "bg-slate-700 text-slate-300 border-slate-600"}`}>
                        {payout.status}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-sm text-slate-300">
                        {new Date(payout.createdAt).toLocaleDateString()}
                      </p>
                    </td>
                    <td className="px-6 py-4 text-right">
                      {payout.status === 'PENDING' ? (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setToApprove(payout)}
                            aria-label={`Approve payout to ${payout.businessName}`}
                            disabled={actionLoading === payout.id}
                            className="p-1.5 text-green-400 hover:text-green-300 hover:bg-green-400/10 rounded-lg transition disabled:opacity-50"
                            title="Approve & Transfer Funds"
                          >
                            {actionLoading === payout.id ? (
                              <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-5 h-5" />
                            )}
                          </button>
                          <button
                            onClick={() => setToCancel(payout)}
                            aria-label={`Cancel payout to ${payout.businessName}`}
                            disabled={actionLoading === payout.id}
                            className="p-1.5 text-red-400 hover:text-red-300 hover:bg-red-400/10 rounded-lg transition disabled:opacity-50"
                            title="Cancel Request"
                          >
                            <XCircle className="w-5 h-5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {payout.transactionReference ? `Ref: ${payout.transactionReference}` : '-'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <AdminPagination page={page} pages={totalPages} total={total} onPageChange={setPage} />
      </div>

      <ConfirmationModal
        isOpen={!!toApprove}
        title="Approve payout"
        message={toApprove ? `Send ₵${toApprove.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} to ${toApprove.businessName} (${toApprove.destinationNetwork} ${toApprove.destinationNumber})?${toApprove.destinationVerified ? "" : " Paystack couldn't confirm the number is registered to that name: check it with the seller first."} The transfer starts straight away and cannot be undone.` : ""}
        confirmLabel="Approve & transfer"
        onConfirm={() => toApprove && handleApprove(toApprove)}
        onCancel={() => setToApprove(null)}
      />

      <ConfirmationModal
        isOpen={!!toCancel}
        title="Cancel payout"
        message={toCancel ? `Cancel the payout request from ${toCancel.businessName}? Their wallet balance isn't changed, so they can request again.` : ""}
        confirmLabel="Cancel payout"
        onConfirm={() => toCancel && handleCancel(toCancel, cancelReason.trim())}
        onCancel={() => {
          setToCancel(null);
          setCancelReason("");
        }}
        isDangerous
      >
        <label htmlFor="cancel-reason" className="block text-sm font-medium text-slate-300 mt-4 mb-1.5">
          Reason (saved with the payout)
        </label>
        <textarea
          id="cancel-reason"
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          rows={3}
          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="e.g. Mobile Money number doesn't match the account name"
        />
      </ConfirmationModal>
    </div>
  );
}

export default function AdminPayoutsPage() {
  return <UrlFilters>{(params) => <AdminPayouts initialStatus={params.get("status") === "PENDING" ? "PENDING" : ""} />}</UrlFilters>;
}

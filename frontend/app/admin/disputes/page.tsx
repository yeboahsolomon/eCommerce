"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Flag } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { adminQueries } from "@/lib/admin-queries";
import { QueryErrorBanner, TableSkeleton } from "@/components/admin/AdminUI";
import UrlFilters from "@/components/admin/UrlFilters";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import type { DisputeStatus, FlagStatus } from "@/types/admin";

const BLUE = "bg-blue-500/15 text-blue-400 border-blue-500/30";
const YELLOW = "bg-yellow-500/15 text-yellow-400 border-yellow-500/30";
const GREEN = "bg-green-500/15 text-green-400 border-green-500/30";
const RED = "bg-red-500/15 text-red-400 border-red-500/30";
const GREY = "bg-slate-500/15 text-slate-400 border-slate-500/30";

const DISPUTE_STATUS: Record<DisputeStatus, { label: string; color: string }> = {
  OPEN: { label: "Open", color: BLUE },
  UNDER_REVIEW: { label: "Under review", color: YELLOW },
  RESOLVED_CUSTOMER: { label: "Resolved for buyer", color: GREEN },
  RESOLVED_SELLER: { label: "Resolved for seller", color: GREEN },
  CLOSED: { label: "Closed", color: GREY },
};

const FLAG_STATUS: Record<FlagStatus, { label: string; color: string }> = {
  PENDING: { label: "Pending", color: BLUE },
  REVIEWED: { label: "Reviewed", color: YELLOW },
  ACTION_TAKEN: { label: "Product hidden", color: RED },
  DISMISSED: { label: "Dismissed", color: GREY },
};

function StatusBadge({ label, color }: { label: string; color: string }) {
  return (
    <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold border uppercase whitespace-nowrap ${color}`}>
      {label}
    </span>
  );
}

function ActionButton({ onClick, disabled, danger, children }: {
  onClick: () => void;
  disabled: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${
        danger ? "bg-red-500/10 text-red-400 hover:bg-red-500/20" : "bg-slate-700 text-slate-200 hover:bg-slate-600"
      }`}
    >
      {children}
    </button>
  );
}

const formatDate = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const th = "py-3.5 px-5";
const td = "py-4 px-5 align-top";
const link = "font-medium text-white hover:text-blue-400";

function Reason({ reason, description }: { reason: string; description: string | null }) {
  return (
    <div className="min-w-[14rem] max-w-sm">
      <p className="text-slate-200 font-medium">{reason}</p>
      {description && <p className="mt-1 text-xs text-slate-400 whitespace-pre-line break-words">{description}</p>}
    </div>
  );
}

function Disputes({ initialTab }: { initialTab: "disputes" | "flagged" }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [toHide, setToHide] = useState<{ id: string; productName: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const disputesQuery = useQuery(adminQueries.disputes());
  const flaggedQuery = useQuery(adminQueries.flaggedProducts());
  const active = activeTab === "disputes" ? disputesQuery : flaggedQuery;

  const run = async (id: string, action: Promise<{ success: boolean; message?: string }>, done: string) => {
    setBusyId(id);
    try {
      const res = await action;
      if (!res.success) {
        toast.error(res.message || "Failed to save the change");
        return;
      }
      toast.success(done);
      void queryClient.invalidateQueries({ queryKey: ["admin", "disputes"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "badges"] });
    } finally {
      setBusyId(null);
    }
  };

  const setDispute = (id: string, status: DisputeStatus) =>
    void run(id, api.updateAdminDisputeStatus(id, status), `Dispute: ${DISPUTE_STATUS[status].label.toLowerCase()}`);
  const setFlag = (id: string, status: FlagStatus) =>
    void run(
      id,
      api.updateAdminFlaggedProductStatus(id, status),
      status === "ACTION_TAKEN" ? "Product hidden from the store" : "Report updated",
    ).then(() => {
      if (status === "ACTION_TAKEN") void queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
    });

  return (
    <div className="space-y-6">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white tracking-tight">Disputes & Reports</h1>
        <p className="text-sm text-slate-400 mt-1">
          Record how order disputes end, and act on reported products. Refunds are sent by the seller, from their order.
        </p>
      </div>

      {active.isError && <QueryErrorBanner error={active.error} onRetry={() => active.refetch()} />}

      <div role="tablist" className="flex space-x-1 bg-slate-900/50 p-1 rounded-lg w-fit border border-slate-700/50 mb-6">
        {([
          ["disputes", "Order Disputes", AlertTriangle],
          ["flagged", "Flagged Products", Flag],
        ] as const).map(([tab, label, Icon]) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
              activeTab === tab ? "bg-slate-700 text-white shadow" : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="bg-slate-800 rounded-xl border border-slate-700/50 overflow-hidden shadow-sm">
        {active.isPending ? (
          <TableSkeleton cols={6} />
        ) : activeTab === "disputes" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-900/40 text-slate-400 uppercase text-xs font-semibold border-b border-slate-700/50">
                <tr>
                  <th className={th}>Order</th>
                  <th className={th}>Buyer</th>
                  <th className={th}>Seller</th>
                  <th className={th}>Reason</th>
                  <th className={th}>Status</th>
                  <th className={th}>Date</th>
                  <th className={`${th} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {!disputesQuery.data?.length && (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-500">No disputes found.</td></tr>
                )}
                {disputesQuery.data?.map((dispute) => {
                  const busy = busyId === dispute.id;
                  const open = dispute.status === "OPEN" || dispute.status === "UNDER_REVIEW";
                  return (
                    <tr key={dispute.id} className="hover:bg-slate-700/20 transition-colors">
                      <td className={`${td} font-mono text-xs`}><Link href={`/admin/orders/${dispute.orderId}`} className={link}>{dispute.orderNumber}</Link></td>
                      <td className={td}><Link href={`/admin/users/${dispute.customerId}`} className={link}>{dispute.customerName}</Link></td>
                      <td className={td}><Link href={`/admin/sellers/${dispute.sellerId}`} className={link}>{dispute.sellerName}</Link></td>
                      <td className={td}><Reason reason={dispute.reason} description={dispute.description} /></td>
                      <td className={td}><StatusBadge {...DISPUTE_STATUS[dispute.status]} /></td>
                      <td className={`${td} text-slate-400 text-xs whitespace-nowrap`}>{formatDate(dispute.date)}</td>
                      <td className={td}>
                        <div className="flex items-center justify-end gap-2">
                          {dispute.status === "OPEN" && (
                            <ActionButton disabled={busy} onClick={() => setDispute(dispute.id, "UNDER_REVIEW")}>Start review</ActionButton>
                          )}
                          {open ? (
                            <>
                              <ActionButton disabled={busy} onClick={() => setDispute(dispute.id, "RESOLVED_CUSTOMER")}>For buyer</ActionButton>
                              <ActionButton disabled={busy} onClick={() => setDispute(dispute.id, "RESOLVED_SELLER")}>For seller</ActionButton>
                              <ActionButton disabled={busy} onClick={() => setDispute(dispute.id, "CLOSED")}>Close</ActionButton>
                            </>
                          ) : (
                            <ActionButton disabled={busy} onClick={() => setDispute(dispute.id, "UNDER_REVIEW")}>Reopen</ActionButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-900/40 text-slate-400 uppercase text-xs font-semibold border-b border-slate-700/50">
                <tr>
                  <th className={th}>Product</th>
                  <th className={th}>Seller</th>
                  <th className={th}>Reason</th>
                  <th className={th}>Reported by</th>
                  <th className={th}>Status</th>
                  <th className={th}>Date</th>
                  <th className={`${th} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {!flaggedQuery.data?.length && (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-500">No flagged products found.</td></tr>
                )}
                {flaggedQuery.data?.map((report) => {
                  const busy = busyId === report.id;
                  return (
                    <tr key={report.id} className="hover:bg-slate-700/20 transition-colors">
                      <td className={td}>
                        {report.productVisible
                          ? <Link href={`/product/${report.productId}`} target="_blank" className={link}>{report.productName}</Link>
                          : <span className="text-white">{report.productName} <span className="text-slate-500">(hidden)</span></span>}
                      </td>
                      <td className={`${td} font-medium text-white`}>{report.sellerName}</td>
                      <td className={td}><Reason reason={report.reason} description={report.description} /></td>
                      <td className={`${td} text-slate-300`}>{report.reportedBy}</td>
                      <td className={td}><StatusBadge {...FLAG_STATUS[report.status]} /></td>
                      <td className={`${td} text-slate-400 text-xs whitespace-nowrap`}>{formatDate(report.date)}</td>
                      <td className={td}>
                        <div className="flex items-center justify-end gap-2">
                          {report.status === "PENDING" && (
                            <ActionButton disabled={busy} onClick={() => setFlag(report.id, "REVIEWED")}>Mark reviewed</ActionButton>
                          )}
                          {(report.status === "PENDING" || report.status === "REVIEWED") && (
                            <>
                              <ActionButton disabled={busy} onClick={() => setFlag(report.id, "DISMISSED")}>Dismiss</ActionButton>
                              <ActionButton disabled={busy} danger onClick={() => setToHide(report)}>Hide product</ActionButton>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmationModal
        isOpen={!!toHide}
        title="Hide product"
        message={`"${toHide?.productName}" is taken off the store straight away. You can show it again from Products.`}
        confirmLabel="Hide product"
        onConfirm={() => {
          if (toHide) setFlag(toHide.id, "ACTION_TAKEN");
          setToHide(null);
        }}
        onCancel={() => setToHide(null)}
        isDangerous
      />
    </div>
  );
}

export default function DisputesPage() {
  return <UrlFilters>{(params) => <Disputes initialTab={params.get("tab") === "flagged" ? "flagged" : "disputes"} />}</UrlFilters>;
}

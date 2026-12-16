"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import SellerList from "@/components/seller/SellerList";
import { api } from "@/lib/api";
import type { ReturnStatus, SellerReturn } from "@/lib/api/shopper";
import { cn } from "@/lib/utils";

type Filter = ReturnStatus | "ALL";

const LABELS: Record<ReturnStatus, { text: string; color: string }> = {
  REQUESTED: { text: "Needs your answer", color: "bg-amber-100 text-amber-800" },
  APPROVED: { text: "Waiting for the items", color: "bg-blue-100 text-blue-800" },
  REJECTED: { text: "Declined", color: "bg-slate-100 text-slate-700" },
  REFUNDED: { text: "Refunded", color: "bg-green-100 text-green-800" },
  CANCELLED: { text: "Cancelled by customer", color: "bg-slate-100 text-slate-700" },
};

const money = (pesewas: number) => `₵${(pesewas / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

export default function SellerReturnsPage() {
  const [filter, setFilter] = useState<Filter>("REQUESTED");
  const [page, setPage] = useState(1);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["seller-returns", filter, page],
    queryFn: async () => {
      const res = await api.getSellerReturns({ page, status: filter === "ALL" ? undefined : filter });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
  });

  return (
    <SellerList<Filter>
      title="Returns"
      subtitle="Approve or decline return requests, then refund once the items are back with you."
      filters={[
        { value: "REQUESTED", label: "New" },
        { value: "APPROVED", label: "Approved" },
        { value: "REFUNDED", label: "Refunded" },
        { value: "REJECTED", label: "Declined" },
        { value: "ALL", label: "All" },
      ]}
      filter={filter}
      onFilter={(f) => { setFilter(f); setPage(1); }}
      isLoading={isLoading}
      isError={isError}
      isEmpty={data?.returns.length === 0}
      emptyText="There are no return requests here."
      page={page}
      totalPages={data?.pagination.pages ?? 1}
      onPage={setPage}
    >
      {data?.returns.map((r) => <ReturnCard key={r.id} request={r} />)}
    </SellerList>
  );
}

function ReturnCard({ request: r }: { request: SellerReturn }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [restock, setRestock] = useState(true);
  const { order, items } = r;
  const refundAmount = money(r.refundInPesewas ?? 0);
  const label = LABELS[r.status];

  const answer = async (status: "APPROVED" | "REJECTED") => {
    if (note.trim().length < 5) {
      toast.error(status === "APPROVED" ? "Tell the customer how to send the items back" : "Tell the customer why");
      return;
    }
    setBusy(true);
    const res = await api.answerReturn(r.id, { status, note: note.trim() });
    setBusy(false);
    if (!res.success) toast.error(res.message || "Couldn't save your answer");
    else toast.success(status === "APPROVED" ? "Return approved. The customer has been told." : "Return declined. The customer has been told.");
    await queryClient.invalidateQueries({ queryKey: ["seller-returns"] });
  };

  const refund = async () => {
    if (!confirm(`Refund ${refundAmount} to ${order.shippingFullName}? This can't be undone.`)) return;
    setBusy(true);
    const res = await api.refundReturn(r.id, restock);
    setBusy(false);
    if (!res.success) toast.error(res.message || "Couldn't send the refund");
    else toast.success("Refund sent. The customer has been told.");
    await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("seller") });
  };

  return (
    <li className="bg-white p-5 rounded-xl border border-slate-100 space-y-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-bold text-slate-900 text-base">Order #{order.orderNumber}</p>
          <p className="text-slate-500">{order.shippingFullName}, {order.shippingPhone}</p>
        </div>
        <span className={cn("px-3 py-1 rounded-full text-xs font-bold", label.color)}>{label.text}</span>
      </div>
      <ul className="text-slate-700">
        {items.map((i) => <li key={i.id}>{i.quantity} × {i.productName}{i.variantName && ` (${i.variantName})`}</li>)}
      </ul>
      {r.refundInPesewas !== null && (
        <p className="text-slate-700">{r.status === "REFUNDED" ? "Refunded" : "Refund if returned"}: <span className="font-semibold">{refundAmount}</span></p>
      )}
      <div className="bg-slate-50 rounded-lg p-4">
        <p className="font-semibold text-slate-900">{r.reason}</p>
        <p className="text-slate-600 whitespace-pre-line break-words">{r.details}</p>
        <p className="text-xs text-slate-400 mt-1">Asked on {new Date(r.createdAt).toLocaleDateString("en-GB")}</p>
      </div>
      {r.sellerNote && <p className="text-slate-600 break-words"><span className="font-semibold">Your answer:</span> {r.sellerNote}</p>}

      {r.status === "REQUESTED" && (
        <div className="space-y-3">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={2}
            aria-label="Message to the customer"
            placeholder="Message to the customer, e.g. where to send the items, or why you can't accept them"
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-slate-900 outline-none focus:ring-2 focus:ring-blue-600"
          />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => answer("APPROVED")} className="px-4 py-2 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700 disabled:opacity-50">
              Approve return
            </button>
            <button type="button" disabled={busy} onClick={() => answer("REJECTED")} className="px-4 py-2 rounded-lg border border-red-200 text-red-600 font-bold hover:bg-red-50 disabled:opacity-50">
              Decline
            </button>
          </div>
        </div>
      )}

      {r.status === "APPROVED" && (
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" disabled={busy} onClick={refund} className="px-4 py-2 rounded-lg bg-green-600 text-white font-bold hover:bg-green-700 disabled:opacity-50 inline-flex items-center gap-2">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Items received, refund {refundAmount}
          </button>
          <label className="flex items-center gap-2 text-slate-700">
            <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
            Put the items back in stock
          </label>
        </div>
      )}
    </li>
  );
}

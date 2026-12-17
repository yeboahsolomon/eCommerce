"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import SellerList from "@/components/seller/SellerList";
import { Badge, ConfirmBox, FilterTabs, PageHeader, buttonPrimary, buttonSecondary, panelClass, textareaClass, type Tone } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/date";
import type { ReturnStatus, SellerReturn } from "@/lib/api/shopper";
import { formatPesewas } from "@/lib/money";
import { cn } from "@/lib/utils";

const FILTERS = ["REQUESTED", "APPROVED", "REFUNDED", "REJECTED", "ALL"] as const;

const LABELS: Record<ReturnStatus, { text: string; tone: Tone }> = {
  REQUESTED: { text: "Needs your answer", tone: "amber" },
  APPROVED: { text: "Waiting for the items", tone: "blue" },
  REJECTED: { text: "Declined", tone: "neutral" },
  REFUNDED: { text: "Refunded", tone: "green" },
  CANCELLED: { text: "Cancelled by customer", tone: "neutral" },
};

export default function SellerReturnsPage() {
  const filters = useUrlFilters();
  const { page } = filters;
  const filter = filters.oneOf("status", FILTERS);

  const query = useQuery({
    queryKey: ["seller-returns", filter, page],
    queryFn: () => unwrap(api.getSellerReturns({ page, status: filter === "ALL" ? undefined : filter })),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-5">
      <PageHeader title="Returns" description="Approve or decline a request, then refund the customer once the items are back with you." />
      <FilterTabs
        label="Returns to show"
        options={[
          { value: "REQUESTED", label: "New" },
          { value: "APPROVED", label: "Approved" },
          { value: "REFUNDED", label: "Refunded" },
          { value: "REJECTED", label: "Declined" },
          { value: "ALL", label: "All" },
        ]}
        value={filter}
        onChange={(status) => filters.set({ status: status === "REQUESTED" ? undefined : status })}
      />
      <SellerList
        what="the return requests"
        query={query}
        items={query.data?.returns}
        empty={{ icon: RotateCcw, title: filter === "REQUESTED" ? "No new return requests" : "No return requests here" }}
        page={page}
        totalPages={query.data?.pagination.pages}
        onPage={(next) => filters.set({ page: next })}
      >
        {(returns) => <ul className="space-y-3">{returns.map((r) => <ReturnCard key={r.id} request={r} />)}</ul>}
      </SellerList>
    </div>
  );
}

function ReturnCard({ request: r }: { request: SellerReturn }) {
  const refreshAll = useRefreshSeller();
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const { order, items } = r;
  const refundAmount = formatPesewas(r.refundInPesewas ?? 0);
  const label = LABELS[r.status];

  const answer = useMutation({
    mutationFn: (status: "APPROVED" | "REJECTED") => unwrap(api.answerReturn(r.id, { status, note: note.trim() })),
    onSuccess: (_, status) => {
      toast.success(`Return ${status === "APPROVED" ? "approved" : "declined"}. The customer has been told.`);
      return refreshAll();
    },
    onError: (error) => toast.error(error.message),
  });
  const submit = (status: "APPROVED" | "REJECTED") => {
    if (note.trim().length >= 5) answer.mutate(status);
    else toast.error(status === "APPROVED" ? "Tell the customer how to send the items back" : "Tell the customer why");
  };

  const refund = useMutation({
    mutationFn: () => unwrap(api.refundReturn(r.id, restock)),
    onSuccess: () => {
      toast.success("Refund sent. The customer has been told.");
      setConfirming(false);
      return refreshAll();
    },
  });

  return (
    <li className={cn(panelClass, "space-y-4 p-5 text-sm")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-slate-900">{order.orderNumber}</p>
          <p className="text-slate-600">{order.shippingFullName}, {order.shippingPhone}</p>
        </div>
        <Badge tone={label.tone}>{label.text}</Badge>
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
        <p className="mt-1 text-slate-600">Asked on {shortDate(r.createdAt)}</p>
      </div>
      {r.sellerNote && <p className="text-slate-600 break-words"><span className="font-semibold">Your answer:</span> {r.sellerNote}</p>}

      {r.status === "REQUESTED" && (
        <div className="space-y-3">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            aria-label="Message to the customer"
            placeholder="Message to the customer, e.g. where to send the items, or why you can't accept them"
            className={textareaClass}
          />
          <div className="flex gap-2">
            <button type="button" disabled={answer.isPending} onClick={() => submit("APPROVED")} className={buttonPrimary}>
              Approve return
            </button>
            <button type="button" disabled={answer.isPending} onClick={() => submit("REJECTED")} className={cn(buttonSecondary, "border-red-300 text-red-700 hover:bg-red-50")}>
              Decline
            </button>
          </div>
        </div>
      )}

      {r.status === "APPROVED" && (
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => setConfirming(true)} className={buttonPrimary}>
            Items received, refund {refundAmount}
          </button>
          <label className="flex items-center gap-2 text-slate-700">
            <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
            Put the items back in stock
          </label>
        </div>
      )}
      {confirming && (
        <ConfirmBox title={`Refund ${refundAmount}?`} confirmText={`Refund ${refundAmount}`} danger busy={refund.isPending} error={refund.error?.message} onConfirm={() => refund.mutate()} onClose={() => setConfirming(false)}>
          {order.shippingFullName} gets the money back. This can&apos;t be undone.
        </ConfirmBox>
      )}
    </li>
  );
}

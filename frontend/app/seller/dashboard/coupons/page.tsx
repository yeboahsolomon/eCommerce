"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { Copy, Pencil, Plus, Ticket, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import SellerList from "@/components/seller/SellerList";
import { Badge, ConfirmBox, PageHeader, buttonPrimary, buttonSecondary, panelClass } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { api } from "@/lib/api";
import { useNow } from "@/lib/client-hooks";
import { formatPesewas } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SellerCoupon } from "@/types/seller";
import CouponDialog from "./CouponDialog";

type Open = { kind: "form"; coupon?: SellerCoupon } | { kind: "delete"; coupon: SellerCoupon } | null;

export default function SellerCouponsPage() {
  const filters = useUrlFilters();
  const { page } = filters;
  const [open, setOpen] = useState<Open>(null);
  const query = useQuery({
    queryKey: ["seller-coupons", page],
    queryFn: () => unwrap(api.getSellerCoupons({ page })),
    placeholderData: keepPreviousData,
  });
  const create = <button type="button" onClick={() => setOpen({ kind: "form" })} className={buttonPrimary}><Plus className="h-4 w-4" /> Create a coupon</button>;

  return (
    <div className="space-y-5">
      <PageHeader title="Coupons" description="Discount codes for your own products. The discount comes out of your earnings." actions={create} />
      <SellerList
        what="your coupons"
        query={query}
        items={query.data?.coupons}
        empty={{ icon: Ticket, title: "No coupons yet", text: "Give customers a code to enter at checkout, for example to bring them back for a second order.", action: create }}
        page={page}
        totalPages={query.data?.pagination.pages}
        onPage={(next) => filters.set({ page: next })}
      >
        {(coupons) => (
          <ul className="grid gap-4 md:grid-cols-2">
            {coupons.map((coupon) => (
              <CouponCard key={coupon.id} coupon={coupon} onEdit={() => setOpen({ kind: "form", coupon })} onDelete={() => setOpen({ kind: "delete", coupon })} />
            ))}
          </ul>
        )}
      </SellerList>
      {open?.kind === "form" && <CouponDialog coupon={open.coupon} onClose={() => setOpen(null)} />}
      {open?.kind === "delete" && <DeleteDialog coupon={open.coupon} onClose={() => setOpen(null)} />}
    </div>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function useCouponState(coupon: SellerCoupon) {
  const now = useNow(60_000) ?? 0;
  if (coupon.usageLimit && coupon.usageCount >= coupon.usageLimit) return { label: "Used up", tone: "neutral" } as const;
  if (coupon.expiresAt && Date.parse(coupon.expiresAt) <= now) return { label: "Expired", tone: "neutral" } as const;
  return coupon.isActive ? ({ label: "Active", tone: "green" } as const) : ({ label: "Off", tone: "neutral" } as const);
}

function CouponCard({ coupon, onEdit, onDelete }: { coupon: SellerCoupon; onEdit: () => void; onDelete: () => void }) {
  const refresh = useRefreshSeller();
  const state = useCouponState(coupon);
  const toggle = useMutation({
    mutationFn: () => unwrap(api.updateSellerCoupon(coupon.id, { isActive: !coupon.isActive })),
    onSuccess: () => {
      toast.success(coupon.isActive ? "Coupon turned off" : "Coupon turned on");
      return refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const copy = () => navigator.clipboard.writeText(coupon.code).then(() => toast.success("Code copied"), () => toast.error("Couldn't copy the code"));

  return (
    <li className={cn(panelClass, "flex flex-col p-5")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xl font-bold tracking-tight text-slate-900">
            {coupon.discountType === "percentage" ? `${coupon.discountValue}% off` : `${formatPesewas(coupon.discountValue)} off`}
          </p>
          <button type="button" onClick={copy} aria-label={`Copy the code ${coupon.code}`} className="mt-1.5 inline-flex max-w-full items-center gap-2 rounded-md border border-dashed border-slate-400 px-2.5 py-1 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            <span className="truncate">{coupon.code}</span> <Copy className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          </button>
        </div>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      <ul className="mt-4 flex-1 space-y-1 text-sm text-slate-600">
        <li>Used {coupon.usageCount} {coupon.usageCount === 1 ? "time" : "times"}{coupon.usageLimit && ` of ${coupon.usageLimit}`}</li>
        {!!coupon.minOrderInPesewas && <li>For orders from {formatPesewas(coupon.minOrderInPesewas)}</li>}
        {coupon.discountType === "percentage" && !!coupon.maxDiscountInPesewas && <li>At most {formatPesewas(coupon.maxDiscountInPesewas)} off</li>}
        <li>{coupon.expiresAt ? `${state.label === "Expired" ? "Ended on" : "Until"} ${day(coupon.expiresAt)}` : "No end date"}</li>
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onEdit} className={buttonSecondary}><Pencil className="h-4 w-4" /> Edit</button>
        <button type="button" onClick={() => toggle.mutate()} disabled={toggle.isPending} className={buttonSecondary}>{coupon.isActive ? "Turn off" : "Turn on"}</button>
        {coupon.usageCount === 0 && (
          <button type="button" onClick={onDelete} aria-label={`Delete ${coupon.code}`} className={cn(buttonSecondary, "text-red-700 hover:bg-red-50")}><Trash2 className="h-4 w-4" /> Delete</button>
        )}
      </div>
    </li>
  );
}

function DeleteDialog({ coupon, onClose }: { coupon: SellerCoupon; onClose: () => void }) {
  const refresh = useRefreshSeller();
  const remove = useMutation({
    mutationFn: () => unwrap(api.deleteSellerCoupon(coupon.id)),
    onSuccess: () => {
      toast.success("Coupon deleted");
      onClose();
      void refresh();
    },
  });
  return (
    <ConfirmBox title={`Delete ${coupon.code}?`} confirmText="Delete coupon" danger busy={remove.isPending} error={remove.error?.message} onConfirm={() => remove.mutate()} onClose={onClose}>
      Customers who have this code can&apos;t use it any more.
    </ConfirmBox>
  );
}

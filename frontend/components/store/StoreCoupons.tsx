"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { shortDate } from "@/lib/date";
import { formatPesewas } from "@/lib/money";
import type { StoreCoupon } from "@/types/seller";

const amount = (pesewas: number) => formatPesewas(pesewas).replace(/\.00$/, "");

function conditions(c: StoreCoupon) {
  return [
    c.minOrderInPesewas ? `on orders from ${amount(c.minOrderInPesewas)}` : "on any order from this store",
    c.discountType === "percentage" && c.maxDiscountInPesewas ? `up to ${amount(c.maxDiscountInPesewas)} off` : "",
    c.expiresAt ? `until ${shortDate(c.expiresAt)}` : "",
  ].filter(Boolean).join(", ");
}

/** Codes the seller chose to show to everybody. */
export default function StoreCoupons({ coupons }: { coupons: StoreCoupon[] }) {
  const copy = (code: string) =>
    navigator.clipboard.writeText(code).then(
      () => toast.success(`${code} copied. Enter it at checkout.`),
      () => toast.error("Couldn't copy the code. Write it down instead."),
    );

  return (
    <section aria-labelledby="coupons-title">
      <h2 id="coupons-title" className="mb-3 text-lg font-bold text-slate-900">Coupons from this store</h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {coupons.map((c) => (
          <li key={c.code} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-dashed border-amber-400 bg-amber-50 p-4">
            <div className="min-w-32 flex-1">
              <p className="font-bold text-slate-900">{c.discountType === "percentage" ? `${c.discountValue}%` : amount(c.discountValue)} off</p>
              <p className="text-sm text-slate-700">{conditions(c)}</p>
            </div>
            <button
              type="button"
              onClick={() => copy(c.code)}
              aria-label={`Copy the code ${c.code}`}
              className="inline-flex h-11 max-w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              <span className="truncate">{c.code}</span> <Copy className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

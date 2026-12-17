import Image from "next/image";
import Link from "next/link";
import { Package } from "lucide-react";
import { DASHBOARD } from "@/components/seller/nav";
import { panelClass } from "@/components/seller/ui";
import { formatCedis } from "@/lib/money";
import type { SellerOverview } from "@/types/seller";

export default function BestSellers({ items, days }: { items: SellerOverview["bestSellers"]; days: number }) {
  return (
    <section aria-labelledby="best-title" className={panelClass}>
      <h2 id="best-title" className="px-5 pb-3 pt-5 font-semibold text-slate-900">Best sellers, last {days} days</h2>
      {items.length === 0 ? (
        <p className="px-5 pb-8 pt-2 text-sm text-slate-600">Nothing sold in this period yet.</p>
      ) : (
        <ol className="pb-2">
          {items.map((item) => (
            <li key={item.productId}>
              <Link href={`${DASHBOARD}/products/${item.productId}/edit`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50">
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100">
                  {item.productImage ? <Image src={item.productImage} alt="" fill sizes="40px" className="object-cover" /> : <Package className="h-5 w-5 text-slate-400" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{item.productName}</span>
                  <span className="block text-sm text-slate-600">{item.unitsSold} sold</span>
                </span>
                <span className="text-sm font-semibold tabular-nums text-slate-900">{formatCedis(item.revenue)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

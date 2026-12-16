"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ImageOff, X } from "lucide-react";
import { clearCompare, MAX_COMPARE, removeFromCompare, useCompare } from "@/lib/compare";

const HIDDEN_ON = ["/compare", "/cart", "/checkout", "/payment", "/auth", "/account", "/seller"];

/** The products picked for comparison, above the bottom menu on phones. */
export default function CompareBar() {
  const pathname = usePathname();
  const products = useCompare();
  if (products.length === 0 || HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;

  return (
    <div
      role="region"
      aria-label="Products to compare"
      className="fixed z-40 bottom-20 md:bottom-6 inset-x-0 mx-auto w-fit max-w-[calc(100vw-1.5rem)] flex items-center gap-2 sm:gap-3 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xl"
    >
      <div className="flex gap-2">
        {products.map((p) => (
          <div key={p.id} className="relative h-10 w-10 sm:h-11 sm:w-11 shrink-0 rounded-lg border border-slate-200 bg-slate-50" title={p.name}>
            {p.image
              ? <Image src={p.image} alt={p.name} width={44} height={44} className="h-full w-full rounded-lg object-cover" />
              : <ImageOff className="h-full w-full p-3 text-slate-300" />}
            <button
              onClick={() => removeFromCompare(p.id)}
              aria-label={`Remove ${p.name} from comparison`}
              className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-700 text-white hover:bg-red-600"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
      {products.length > 1 ? (
        <Link href="/compare" className="shrink-0 whitespace-nowrap rounded-xl bg-blue-600 px-3 sm:px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
          Compare
        </Link>
      ) : (
        <span className="text-xs text-slate-500">Add another product to compare (up to {MAX_COMPARE})</span>
      )}
      <button onClick={clearCompare} className="shrink-0 pr-1 text-xs font-medium text-slate-500 hover:text-red-600">Clear</button>
    </div>
  );
}

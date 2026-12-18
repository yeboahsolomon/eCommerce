"use client";

import Image from "next/image";
import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { ImageOff, Loader2, Scale, ShoppingCart, X } from "lucide-react";
import { Stars } from "@/components/product/ProductReviews";
import { useCart } from "@/context/CartContext";
import { api } from "@/lib/api";
import { clearCompare, MAX_COMPARE, removeFromCompare, useCompare } from "@/lib/compare";
import { variantInStock } from "@/lib/utils";
import type { Product } from "@/types";

import { useSite } from "@/context/SiteContext";
import type { SiteBrand } from "@/lib/site";
const cedis = (pesewas: number) =>
  `₵${(pesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const inStock = (p: Product) => (p.variants?.length ? p.variants.some((v) => variantInStock(p, v)) : p.inStock);

function price(p: Product) {
  // Options can have their own price
  const prices = p.variants?.length ? p.variants.map((v) => v.priceInPesewas || p.priceInPesewas) : [p.priceInPesewas];
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  return (
    <span className="text-base font-bold text-slate-900">
      {low === high ? cedis(low) : `${cedis(low)} – ${cedis(high)}`}
      {low === high && !!p.comparePriceInPesewas && p.comparePriceInPesewas > low && (
        <span className="ml-2 text-sm font-normal text-slate-400 line-through">{cedis(p.comparePriceInPesewas)}</span>
      )}
    </span>
  );
}

const ROWS: [label: string, value: (p: Product, site: SiteBrand) => React.ReactNode][] = [
  ["Price", price],
  ["Rating", (p) => p.reviewCount
    ? (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <Stars value={Number(p.averageRating)} /> {Number(p.averageRating).toFixed(1)} ({p.reviewCount})
      </span>
    )
    : "No reviews yet"],
  ["Availability", (p) => inStock(p)
    ? <span className="font-medium text-green-700">In stock</span>
    : <span className="font-medium text-red-600">Out of stock</span>],
  ["Delivery", (p) => p.deliveryFeeInPesewas === 0
    ? "Free delivery"
    : typeof p.deliveryFeeInPesewas === "number" ? cedis(p.deliveryFeeInPesewas) : "Worked out at checkout from your location"],
  ["Options", (p) => p.variants?.length ? p.variants.map((v) => v.name).join(", ") : "None"],
  ["Category", (p) => p.category?.name ?? "—"],
  ["Seller", (p, site) => p.seller?.businessName ?? site.officialStoreName],
  ["Ships from", (p) => p.seller?.ghanaRegion ?? "—"],
  ["Description", (p) => p.description ? <span className="line-clamp-8 whitespace-pre-line">{p.description}</span> : "—"],
];

export default function ComparePage() {
  const site = useSite();
  const picked = useCompare();
  const { addItem } = useCart();
  // Loaded fresh, so prices and stock are today's. null = no longer on sale.
  const results = useQueries({
    queries: picked.map(({ id }) => ({
      queryKey: ["compare", id],
      queryFn: async (): Promise<Product | null> => {
        const res = await api.getProduct(id);
        if (res.success && res.data?.product) {
          const p = res.data.product;
          return p.isActive === false ? null : { ...p, image: p.images?.[0]?.url ?? p.image ?? null };
        }
        if (res.status === 404) return null;
        throw new Error(res.message || "Couldn't load this product");
      },
      staleTime: 0,
      retry: 1,
    })),
  });

  if (picked.length === 0) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center text-center px-4">
        <Scale className="h-14 w-14 text-slate-300 mb-4" />
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Nothing to compare yet</h1>
        <p className="text-slate-500 mb-6">Tap the scales on a product to add it. You can compare up to {MAX_COMPARE} side by side.</p>
        <Link href="/products" className="bg-blue-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-blue-700 transition">
          Browse products
        </Link>
      </div>
    );
  }

  return (
    <div className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Compare products</h1>
        <div className="flex items-center gap-4 text-sm font-medium">
          {picked.length < MAX_COMPARE && <Link href="/products" className="text-blue-600 hover:underline">Add another product</Link>}
          <button onClick={clearCompare} className="text-slate-500 hover:text-red-600">Clear all</button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white" tabIndex={0} role="region" aria-label="Product comparison">
        <table className="w-full table-fixed text-left text-sm text-slate-600" style={{ minWidth: 112 + picked.length * 180 }}>
          <thead>
            <tr className="align-top">
              <td className="sticky left-0 z-20 w-28 sm:w-36 bg-slate-50 p-3 sm:p-4" />
              {picked.map((item, i) => {
                const { data, isPending, isError, refetch } = results[i];
                const image = data?.image ?? item.image;
                return (
                  <th key={item.id} scope="col" className="relative border-l border-slate-100 p-3 sm:p-4 font-normal">
                    <button
                      onClick={() => removeFromCompare(item.id)}
                      aria-label={`Remove ${item.name} from comparison`}
                      className="absolute right-2 top-2 z-10 rounded-full bg-white p-1.5 text-slate-500 shadow hover:text-red-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                    <div className="mb-3 flex aspect-square w-full max-w-44 items-center justify-center overflow-hidden rounded-xl bg-slate-50">
                      {image
                        ? <Image src={image} alt="" width={176} height={176} className="h-full w-full object-cover" />
                        : <ImageOff className="h-8 w-8 text-slate-300" />}
                    </div>
                    <Link href={`/product/${item.id}`} className="mb-3 min-h-10 font-semibold text-slate-900 hover:text-blue-600 line-clamp-2">
                      {data?.name ?? item.name}
                    </Link>
                    {isPending && <Loader2 aria-label="Loading" className="h-5 w-5 animate-spin text-blue-600" />}
                    {isError && (
                      <p className="text-red-600">
                        Couldn&apos;t load this product.{" "}
                        <button onClick={() => refetch()} className="font-medium underline">Try again</button>
                      </p>
                    )}
                    {data === null && <p className="text-red-600">No longer on sale</p>}
                    {data && (data.variants?.length ? (
                      <Link href={`/product/${data.id}`} className="block rounded-lg bg-blue-600 px-3 py-2 text-center font-semibold text-white hover:bg-blue-700">
                        Choose options
                      </Link>
                    ) : (
                      <button
                        onClick={() => addItem(data.id, 1, data)}
                        disabled={!inStock(data)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <ShoppingCart className="h-4 w-4" /> {inStock(data) ? "Add to cart" : "Out of stock"}
                      </button>
                    ))}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([label, value]) => (
              <tr key={label} className="border-t border-slate-100 align-top">
                <th scope="row" className="sticky left-0 z-20 bg-slate-50 p-3 sm:p-4 text-xs sm:text-sm font-semibold text-slate-700">{label}</th>
                {picked.map((item, i) => {
                  const product = results[i].data;
                  return (
                    <td key={item.id} className="border-l border-slate-100 p-3 sm:p-4 break-words">
                      {product ? value(product, site) : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

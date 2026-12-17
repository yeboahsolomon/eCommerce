"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Package, Star, Store } from "lucide-react";
import { toast } from "sonner";
import Pagination from "@/components/listing/Pagination";
import { Stars } from "@/components/product/ProductReviews";
import ReviewDialog from "@/components/product/ReviewDialog";
import ReviewPhotos from "@/components/product/ReviewPhotos";
import AccountPage from "@/components/shared/AccountPage";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import type { ApiResponse } from "@/lib/api/client";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Thumb({ src }: { src: string | null }) {
  return (
    <div className="relative h-16 w-16 bg-slate-100 rounded-lg overflow-hidden shrink-0 flex items-center justify-center">
      {src ? <Image src={src} alt="" fill sizes="64px" className="object-cover" /> : <Package className="h-6 w-6 text-slate-300" />}
    </div>
  );
}

function HiddenBadge() {
  return (
    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200" title="It breaks our review rules">
      Hidden by our team
    </span>
  );
}

const card = "bg-white rounded-xl border border-slate-200 p-5 flex gap-4";

type Open = Pick<React.ComponentProps<typeof ReviewDialog>, "productName" | "target" | "initial">;

export default function MyReviewsPage() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Open | null>(null);

  const { data, isError } = useQuery({
    queryKey: ["my-reviews", "list", page],
    queryFn: async () => {
      const res = await api.getMyProductReviews({ page, limit: 10 });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    enabled: isAuthenticated,
    placeholderData: keepPreviousData,
  });
  const { data: overview } = useQuery({
    queryKey: ["my-reviews", "overview"],
    queryFn: async () => {
      const res = await api.getMyReviewOverview();
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    enabled: isAuthenticated,
  });
  const waiting = overview?.waiting ?? [];
  const stores = overview?.stores ?? [];
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["my-reviews"] });
    void queryClient.invalidateQueries({ queryKey: ["product-reviews"] });
  };

  const remove = async (question: string, request: () => Promise<ApiResponse<unknown>>) => {
    if (!confirm(question)) return false;
    const res = await request();
    if (!res.success) {
      toast.error(res.message || "Couldn't delete it");
      return false;
    }
    toast.success("Deleted");
    refresh();
    return true;
  };

  const actions = (onEdit: () => void, onDelete: () => void, name: string) => (
    <div className="flex gap-4 pt-1 text-sm font-medium">
      <button type="button" onClick={onEdit} aria-label={`Edit your review of ${name}`} className="text-blue-600 hover:underline">Edit</button>
      <button type="button" onClick={onDelete} aria-label={`Delete your review of ${name}`} className="text-red-600 hover:underline">Delete</button>
    </div>
  );
  const heading = "text-lg font-semibold text-slate-900 mb-3";

  return (
    <AccountPage title="My Reviews">
      {isError ? (
        <p className="text-slate-500">We couldn&apos;t load your reviews. Please try again.</p>
      ) : !data ? (
        <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : (
        <div className="space-y-10">
          {waiting.length > 0 && (
            <section>
              <h2 className={heading}>Waiting for your review</h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {waiting.map((product) => (
                  <li key={product.id} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-4">
                    <Thumb src={product.image} />
                    <div className="min-w-0 space-y-1.5">
                      <Link href={`/product/${product.slug}`} className="block font-medium text-slate-900 hover:text-blue-600 line-clamp-2">{product.name}</Link>
                      <button
                        type="button"
                        onClick={() => setOpen({ productName: product.name, target: { productId: product.id } })}
                        aria-label={`Write a review of ${product.name}`}
                        className="text-sm font-medium text-blue-600 hover:underline"
                      >
                        Write a review
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.reviews.length > 0 ? (
            <section>
              <h2 className={heading}>Products you reviewed</h2>
              <ul className="space-y-4">
                {data.reviews.map((r) => (
                  <li key={r.id} className={card}>
                    <Thumb src={r.product.image} />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <Link href={`/product/${r.product.slug}`} className="font-medium text-slate-900 hover:text-blue-600">{r.product.name}</Link>
                      <div className="flex flex-wrap items-center gap-2">
                        <Stars value={r.rating} />
                        <span className="text-xs text-slate-500">{shortDate(r.createdAt)}</span>
                        {r.hidden && <HiddenBadge />}
                      </div>
                      {r.title && <p className="text-sm font-semibold text-slate-800 break-words">{r.title}</p>}
                      {r.comment && <p className="text-sm text-slate-600 whitespace-pre-line break-words">{r.comment}</p>}
                      <ReviewPhotos images={r.images} />
                      {r.sellerReply && (
                        <p className="text-sm text-slate-600 border-l-2 border-blue-200 pl-3 whitespace-pre-line break-words">
                          <span className="font-semibold text-slate-800">Seller: </span>{r.sellerReply}
                        </p>
                      )}
                      {actions(
                        () => setOpen({ productName: r.product.name, target: { reviewId: r.id }, initial: r }),
                        async () => {
                          const last = data.reviews.length === 1 && page > 1;
                          if ((await remove(`Delete your review of ${r.product.name}?`, () => api.deleteReview(r.id))) && last) setPage(page - 1);
                        },
                        r.product.name,
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination page={page} totalPages={data.pagination.pages ?? 1} onChange={setPage} />
            </section>
          ) : waiting.length === 0 && stores.length === 0 && (
            <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
              <Star className="h-12 w-12 text-slate-300 mx-auto mb-4" />
              <h2 className="text-lg font-medium text-slate-900 mb-1">No reviews yet</h2>
              <p className="text-slate-500 mb-6">Once an order is delivered, you can review what you bought here.</p>
              <Link href="/account/orders" className="inline-block bg-blue-600 text-white px-6 py-2.5 rounded-lg font-medium hover:bg-blue-700">My orders</Link>
            </div>
          )}

          {stores.length > 0 && (
            <section>
              <h2 className={heading}>Sellers you rated</h2>
              <ul className="space-y-4">
                {stores.map((s) => (
                  <li key={s.sellerId} className={card}>
                    <div className="h-16 w-16 bg-slate-100 rounded-lg shrink-0 flex items-center justify-center"><Store className="h-6 w-6 text-slate-400" /></div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <Link href={`/shop/${s.seller.slug}`} className="font-medium text-slate-900 hover:text-blue-600">{s.seller.businessName}</Link>
                      <div className="flex flex-wrap items-center gap-2">
                        <Stars value={s.rating} />
                        <span className="text-xs text-slate-500">{shortDate(s.createdAt)}</span>
                        {s.hidden && <HiddenBadge />}
                      </div>
                      {s.comment && <p className="text-sm text-slate-600 whitespace-pre-line break-words">{s.comment}</p>}
                      {actions(
                        () => setOpen({ productName: s.seller.businessName, target: { sellerId: s.sellerId, editing: true }, initial: s }),
                        () => void remove(`Delete your rating of ${s.seller.businessName}?`, () => api.deleteSellerReview(s.sellerId)),
                        s.seller.businessName,
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {open && <ReviewDialog {...open} onSaved={refresh} onClose={() => setOpen(null)} />}
    </AccountPage>
  );
}

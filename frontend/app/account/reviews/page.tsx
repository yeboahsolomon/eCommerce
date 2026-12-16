"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Package, Star } from "lucide-react";
import { toast } from "sonner";
import Pagination from "@/components/listing/Pagination";
import { Stars } from "@/components/product/ProductReviews";
import ReviewDialog from "@/components/product/ReviewDialog";
import AccountPage from "@/components/shared/AccountPage";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import type { MyReview } from "@/lib/api/shopper";

export default function MyReviewsPage() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<MyReview | null>(null);

  const { data, isError } = useQuery({
    queryKey: ["my-reviews", page],
    queryFn: async () => {
      const res = await api.getMyProductReviews({ page, limit: 10 });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    enabled: isAuthenticated,
    placeholderData: keepPreviousData,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["my-reviews"] });

  const remove = async (review: MyReview) => {
    if (!confirm(`Delete your review of ${review.product.name}?`)) return;
    const res = await api.deleteReview(review.id);
    if (!res.success) return toast.error(res.message || "Couldn't delete your review");
    toast.success("Review deleted");
    if (data?.reviews.length === 1 && page > 1) setPage(page - 1);
    void refresh();
  };

  return (
    <AccountPage title="My Reviews">
      {isError ? (
        <p className="text-slate-500">We couldn&apos;t load your reviews. Please try again.</p>
      ) : !data ? (
        <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : data.reviews.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
          <Star className="h-12 w-12 text-slate-300 mx-auto mb-4" />
          <h2 className="text-lg font-medium text-slate-900 mb-1">No reviews yet</h2>
          <p className="text-slate-500 mb-6">Open a delivered order to review what you bought.</p>
          <Link href="/account/orders" className="inline-block bg-blue-600 text-white px-6 py-2.5 rounded-lg font-medium hover:bg-blue-700">My orders</Link>
        </div>
      ) : (
        <>
          <ul className="space-y-4">
            {data.reviews.map((r) => (
              <li key={r.id} className="bg-white rounded-xl border border-slate-200 p-5 flex gap-4">
                <div className="relative h-16 w-16 bg-slate-100 rounded-lg overflow-hidden shrink-0 flex items-center justify-center">
                  {r.product.image
                    ? <Image src={r.product.image} alt="" fill sizes="64px" className="object-cover" />
                    : <Package className="h-6 w-6 text-slate-300" />}
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <Link href={`/product/${r.product.slug}`} className="font-medium text-slate-900 hover:text-blue-600">{r.product.name}</Link>
                  <div className="flex flex-wrap items-center gap-2">
                    <Stars value={r.rating} />
                    <span className="text-xs text-slate-400">
                      {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  </div>
                  {r.title && <p className="text-sm font-semibold text-slate-800">{r.title}</p>}
                  {r.comment && <p className="text-sm text-slate-600 whitespace-pre-line break-words">{r.comment}</p>}
                  {r.sellerReply && (
                    <p className="text-sm text-slate-600 border-l-2 border-blue-200 pl-3 whitespace-pre-line break-words">
                      <span className="font-semibold text-slate-800">Seller: </span>{r.sellerReply}
                    </p>
                  )}
                  <div className="flex gap-4 pt-1 text-sm font-medium">
                    <button type="button" onClick={() => setEditing(r)} className="text-blue-600 hover:underline">Edit</button>
                    <button type="button" onClick={() => remove(r)} className="text-red-600 hover:underline">Delete</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={page} totalPages={data.pagination.pages ?? 1} onChange={setPage} />
        </>
      )}

      {editing && (
        <ReviewDialog
          productName={editing.product.name}
          target={{ reviewId: editing.id }}
          initial={editing}
          onSaved={refresh}
          onClose={() => setEditing(null)}
        />
      )}
    </AccountPage>
  );
}

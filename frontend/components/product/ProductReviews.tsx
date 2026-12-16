"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Loader2, Star, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { loginHref } from "@/lib/auth-redirect";
import { cn } from "@/lib/utils";
import ReviewDialog from "./ReviewDialog";

const PAGE_SIZE = 5;
const SORTS = [
  { value: "recent", label: "Most recent" },
  { value: "helpful", label: "Most helpful" },
  { value: "rating_high", label: "Highest rating" },
  { value: "rating_low", label: "Lowest rating" },
];

export function Stars({ value, className = "h-4 w-4" }: { value: number; className?: string }) {
  return (
    <span className="flex" role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} className={cn(className, star <= Math.round(value) ? "fill-yellow-400 text-yellow-400" : "text-slate-300")} />
      ))}
    </span>
  );
}

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export default function ProductReviews({ productId, productName }: { productId: string; productName: string }) {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState("recent");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [isWriting, setIsWriting] = useState(false);

  const { data, isFetching } = useQuery({
    queryKey: ["product-reviews", productId, isAuthenticated, sort, limit],
    queryFn: async () => {
      const res = await api.getProductReviews(productId, { limit, sort });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    placeholderData: keepPreviousData,
  });
  const reviews = data?.reviews ?? [];
  const summary = data?.summary;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["product-reviews", productId] });
  const hasReviewed = reviews.some((r) => r.isMine);

  const needLogin = () => {
    if (isAuthenticated) return false;
    router.push(loginHref(`/product/${productId}`));
    return true;
  };

  const vote = async (reviewId: string) => {
    if (needLogin()) return;
    const res = await api.toggleReviewHelpful(reviewId);
    if (res.success) void refresh();
    else toast.error(res.message || "Couldn't save your vote");
  };

  const writeButton = (
    <button
      type="button"
      onClick={() => !needLogin() && setIsWriting(true)}
      className="bg-white border border-slate-300 text-slate-700 text-sm font-semibold px-4 py-2 rounded-lg hover:bg-slate-50 transition"
    >
      Write a Review
    </button>
  );

  return (
    <section id="reviews" className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden scroll-mt-32">
      <div className="border-b border-slate-200 px-6 py-4 bg-slate-50 flex flex-wrap justify-between items-center gap-3">
        <h3 className="font-bold text-slate-900 text-lg">Customer Reviews</h3>
        {reviews.length > 0 && !hasReviewed && writeButton}
      </div>
      <div className="p-6 lg:p-8">
        {summary && summary.totalReviews > 0 && (
          <div className="flex flex-col sm:flex-row items-start gap-8 mb-8 pb-8 border-b border-slate-100">
            <div className="text-center flex-shrink-0">
              <p className="text-5xl font-extrabold text-slate-900">{summary.averageRating.toFixed(1)}</p>
              <div className="flex justify-center my-2"><Stars value={summary.averageRating} className="h-5 w-5" /></div>
              <p className="text-sm text-slate-500">{summary.totalReviews} review{summary.totalReviews !== 1 ? "s" : ""}</p>
            </div>
            <div className="flex-1 space-y-2 w-full">
              {([5, 4, 3, 2, 1] as const).map((rating) => {
                const count = summary.distribution[rating] || 0;
                return (
                  <div key={rating} className="flex items-center gap-3">
                    <span className="text-sm font-medium text-slate-600 w-8 text-right">{rating}★</span>
                    <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-yellow-400 rounded-full" style={{ width: `${(count / summary.totalReviews) * 100}%` }} />
                    </div>
                    <span className="text-xs text-slate-400 w-8">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {reviews.length > 1 && (
          <label className="flex items-center justify-end gap-2 mb-6 text-sm text-slate-500">
            Sort by
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-slate-700 bg-white outline-none focus:ring-2 focus:ring-blue-600"
            >
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
        )}

        {reviews.length > 0 ? (
          <ul className="space-y-6">
            {reviews.map((review) => (
              <li key={review.id} className="flex gap-4">
                <div aria-hidden="true" className="h-12 w-12 flex-shrink-0 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-500 text-lg">
                  {review.user?.name?.charAt(0).toUpperCase() || "?"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{review.user?.name || "Customer"}</span>
                      {review.isVerifiedPurchase && (
                        <span className="flex items-center text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full font-medium">
                          <BadgeCheck className="h-3 w-3 mr-1" /> Verified Purchase
                        </span>
                      )}
                    </div>
                    <span className="text-sm text-slate-400">{longDate(review.createdAt)}</span>
                  </div>
                  <div className="mb-3"><Stars value={review.rating} /></div>
                  {review.title && <h4 className="font-semibold text-slate-900 mb-1">{review.title}</h4>}
                  {review.comment && <p className="text-slate-600 text-sm leading-relaxed whitespace-pre-line break-words">{review.comment}</p>}

                  {review.sellerReply && (
                    <div className="mt-3 border-l-2 border-blue-200 bg-slate-50 rounded-r-lg px-4 py-3 text-sm">
                      <p className="font-semibold text-slate-800 mb-0.5">Reply from the seller</p>
                      <p className="text-slate-600 whitespace-pre-line break-words">{review.sellerReply}</p>
                    </div>
                  )}

                  {!review.isMine && (
                    <button
                      type="button"
                      onClick={() => vote(review.id)}
                      aria-pressed={review.votedHelpful}
                      className={cn(
                        "mt-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-full border px-3 py-1 transition",
                        review.votedHelpful ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500 hover:bg-slate-50",
                      )}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" /> Helpful{review.helpfulCount > 0 && ` (${review.helpfulCount})`}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : isFetching && !data ? (
          <Loader2 className="h-6 w-6 animate-spin text-blue-600 mx-auto" />
        ) : (
          <div className="text-center py-12 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
            <Star className="h-12 w-12 text-slate-300 mx-auto mb-3" />
            <h4 className="text-lg font-medium text-slate-900 mb-2">No reviews yet</h4>
            <p className="text-slate-500 text-sm mb-6">Be the first to review this product and help other shoppers!</p>
            {writeButton}
          </div>
        )}

        {data && data.pagination.total > reviews.length && limit < 50 && (
          <div className="text-center mt-8">
            <button
              type="button"
              disabled={isFetching}
              onClick={() => setLimit((n) => Math.min(50, n + 10))}
              className="text-sm font-semibold text-blue-600 hover:underline disabled:opacity-50"
            >
              Show more reviews
            </button>
          </div>
        )}
      </div>

      {isWriting && (
        <ReviewDialog productName={productName} target={{ productId }} onSaved={refresh} onClose={() => setIsWriting(false)} />
      )}
    </section>
  );
}

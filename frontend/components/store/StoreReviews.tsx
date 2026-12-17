"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { BadgeCheck, Loader2 } from "lucide-react";
import { Stars } from "@/components/product/ProductReviews";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/date";

/** What customers say about the store itself. They rate it from "My reviews" once an order has arrived. */
export default function StoreReviews({ storeId }: { storeId: string }) {
  const { data, isLoading, isError, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["store-reviews", storeId],
    queryFn: async ({ pageParam }) => {
      const res = await api.getStoreReviews(storeId, { page: pageParam, limit: 10 });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    initialPageParam: 1,
    getNextPageParam: ({ pagination: p }) => (p.page < p.pages ? p.page + 1 : undefined),
  });
  const summary = data?.pages[0].summary;
  // A rating added meanwhile moves the rest down a page: don't list one twice.
  const reviews = [...new Map(data?.pages.flatMap((p) => p.reviews).map((r) => [r.id, r])).values()];

  return (
    <section id="store-reviews" aria-labelledby="reviews-title" className="scroll-mt-32 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div>
          <h2 id="reviews-title" className="text-lg font-bold text-slate-900">Store reviews</h2>
          {!!summary?.totalReviews && (
            <p className="mt-1 flex items-center gap-2 text-sm text-slate-600">
              <Stars value={summary.averageRating} />
              {summary.averageRating.toFixed(1)} out of 5 from {summary.totalReviews} {summary.totalReviews === 1 ? "customer" : "customers"}
            </p>
          )}
        </div>
        <Link href="/account/reviews" className="py-2 text-sm font-semibold text-blue-700 hover:underline">Bought here? Rate the store</Link>
      </div>

      {isLoading ? (
        <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-blue-600" aria-label="Loading reviews" />
      ) : isError ? (
        <p className="py-8 text-center text-sm text-slate-600">
          The reviews couldn&apos;t be loaded.{" "}
          <button type="button" onClick={() => void refetch()} className="font-semibold text-blue-700 hover:underline">Try again</button>
        </p>
      ) : reviews.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-600">No customer has rated this store yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {reviews.map((review) => (
            <li key={review.id} className="py-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-slate-900">{review.user.name}</span>
                <Stars value={review.rating} />
                <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700"><BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verified purchase</span>
                <span className="text-sm text-slate-500">{shortDate(review.createdAt)}</span>
              </div>
              {review.comment && <p className="mt-1.5 max-w-3xl whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">{review.comment}</p>}
            </li>
          ))}
        </ul>
      )}

      {hasNextPage && (
        <button type="button" onClick={() => void fetchNextPage()} disabled={isFetchingNextPage} className="mt-2 h-11 w-full rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 sm:w-auto sm:px-6">
          {isFetchingNextPage ? "Loading…" : "Show more reviews"}
        </button>
      )}
    </section>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Camera, Loader2, Star, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { loginHref } from "@/lib/auth-redirect";
import { cn } from "@/lib/utils";
import ReportReviewButton from "./ReportReviewButton";
import ReviewDialog from "./ReviewDialog";
import ReviewPhotos from "./ReviewPhotos";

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

interface ProductReviewsProps {
  productId: string;
  productName: string;
  /** The shopper wrote, changed or deleted a review, so the product's stars changed. */
  onRatingChange?: () => void;
}

export default function ProductReviews({ productId, productName, onRatingChange }: ProductReviewsProps) {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const section = useRef<HTMLElement>(null);
  const [sort, setSort] = useState("recent");
  const [rating, setRating] = useState<number | null>(null);
  const [photosOnly, setPhotosOnly] = useState(false);
  const [isWriting, setIsWriting] = useState(false);

  const query = useInfiniteQuery({
    queryKey: ["product-reviews", productId, isAuthenticated, sort, rating, photosOnly],
    queryFn: async ({ pageParam }) => {
      const res = await api.getProductReviews(productId, {
        page: pageParam, limit: PAGE_SIZE, sort, rating: rating ?? undefined, photos: photosOnly || undefined,
      });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    initialPageParam: 1,
    getNextPageParam: ({ pagination: p }) => (p.page < (p.pages ?? 1) ? p.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });

  // The section appears after the page has loaded, too late for the browser's own #reviews jump.
  useEffect(() => {
    if (window.location.hash === "#reviews") section.current?.scrollIntoView();
  }, []);

  const first = query.data?.pages[0];
  const { summary, mine } = first ?? {};
  // A review added meanwhile moves the rest down a page: don't list one twice.
  const reviews = [...new Map(query.data?.pages.flatMap((p) => p.reviews).map((r) => [r.id, r])).values()];
  const filtered = rating !== null || photosOnly;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["product-reviews", productId] });
  const changed = () => {
    void refresh();
    void queryClient.invalidateQueries({ queryKey: ["my-reviews"] });
    onRatingChange?.();
  };

  const needLogin = () => {
    if (isAuthenticated) return false;
    router.push(loginHref(`/product/${productId}#reviews`));
    return true;
  };

  const vote = async (reviewId: string) => {
    if (needLogin()) return;
    const res = await api.toggleReviewHelpful(reviewId);
    if (res.success) void refresh();
    else toast.error(res.message || "Couldn't save your vote");
  };

  const remove = async () => {
    if (!mine || !confirm("Delete your review?")) return;
    const res = await api.deleteReview(mine.id);
    if (!res.success) return toast.error(res.message || "Couldn't delete your review");
    toast.success("Review deleted");
    changed();
  };

  const canWrite = !isAuthenticated || !!mine || !!first?.canReview;
  const writeButton = canWrite && (
    <button
      type="button"
      onClick={() => !needLogin() && setIsWriting(true)}
      className="bg-white border border-slate-300 text-slate-700 text-sm font-semibold px-4 py-2 rounded-lg hover:bg-slate-50 transition"
    >
      {mine ? "Edit your review" : "Write a review"}
    </button>
  );
  const chip = (active: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition",
      active ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50",
    );

  return (
    <section ref={section} id="reviews" className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden scroll-mt-32">
      <div className="border-b border-slate-200 px-6 py-4 bg-slate-50 flex flex-wrap justify-between items-center gap-3">
        <h3 className="font-bold text-slate-900 text-lg">Customer Reviews</h3>
        {first && !first.isOwnProduct && (
          writeButton || <p className="text-sm text-slate-500">You can review this once you&apos;ve received it.</p>
        )}
      </div>
      <div className="p-6 lg:p-8">
        {mine?.hidden && (
          <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Our team hid your review because it breaks our review rules. Other shoppers don&apos;t see it.
          </p>
        )}

        {summary && summary.totalReviews > 0 && (
          <>
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-8 mb-6">
              <div className="text-center flex-shrink-0">
                <p className="text-5xl font-extrabold text-slate-900">{summary.averageRating.toFixed(1)}</p>
                <div className="flex justify-center my-2"><Stars value={summary.averageRating} className="h-5 w-5" /></div>
                <p className="text-sm text-slate-500">{summary.totalReviews} review{summary.totalReviews !== 1 ? "s" : ""}</p>
              </div>
              <div className="flex-1 space-y-1 w-full">
                {([5, 4, 3, 2, 1] as const).map((stars) => {
                  const count = summary.distribution[stars] || 0;
                  return (
                    <button
                      key={stars}
                      type="button"
                      disabled={count === 0}
                      aria-pressed={rating === stars}
                      aria-label={`Show ${stars}-star reviews (${count})`}
                      onClick={() => setRating(rating === stars ? null : stars)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-md px-2 py-1 transition enabled:hover:bg-slate-50 disabled:cursor-default",
                        rating === stars && "bg-blue-50",
                      )}
                    >
                      <span className="text-sm font-medium text-slate-600 w-8 text-right">{stars}★</span>
                      <span className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <span className="block h-full bg-yellow-400 rounded-full" style={{ width: `${(count / summary.totalReviews) * 100}%` }} />
                      </span>
                      <span className="text-xs text-slate-500 w-8 text-left">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-100 py-3 mb-6">
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!filtered} onClick={() => { setRating(null); setPhotosOnly(false); }} className={chip(!filtered)}>
                  All
                </button>
                {summary.withPhotos > 0 && (
                  <button type="button" aria-pressed={photosOnly} onClick={() => setPhotosOnly(!photosOnly)} className={chip(photosOnly)}>
                    <Camera className="h-3.5 w-3.5" /> With photos ({summary.withPhotos})
                  </button>
                )}
                {rating !== null && <span className={chip(true)}>{rating} star{rating > 1 && "s"}</span>}
              </div>
              {summary.totalReviews > 1 && (
                <label className="flex items-center gap-2 text-sm text-slate-500">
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
            </div>
          </>
        )}

        {query.isPending ? (
          <Loader2 className="h-6 w-6 animate-spin text-blue-600 mx-auto" />
        ) : !first ? (
          <div className="text-center py-8 text-sm text-slate-500">
            <p className="mb-3">We couldn&apos;t load the reviews.</p>
            <button type="button" onClick={() => void query.refetch()} className="font-semibold text-blue-600 hover:underline">Try again</button>
          </div>
        ) : reviews.length > 0 ? (
          <ul className={cn("space-y-6 transition-opacity", query.isPlaceholderData && "opacity-50")}>
            {reviews.map((review) => (
              <li key={review.id} className="flex gap-4">
                <div aria-hidden="true" className="h-10 w-10 sm:h-12 sm:w-12 flex-shrink-0 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-500 text-lg">
                  {review.user.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{review.isMine ? "You" : review.user.name}</span>
                      {review.isVerifiedPurchase && (
                        <span className="flex items-center text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full font-medium">
                          <BadgeCheck className="h-3 w-3 mr-1" /> Verified Purchase
                        </span>
                      )}
                    </div>
                    <span className="text-sm text-slate-500">{longDate(review.createdAt)}{review.editedAt && " (edited)"}</span>
                  </div>
                  <Stars value={review.rating} />
                  {review.title && <h4 className="font-semibold text-slate-900 break-words">{review.title}</h4>}
                  {review.comment && <p className="text-slate-600 text-sm leading-relaxed whitespace-pre-line break-words">{review.comment}</p>}
                  <ReviewPhotos images={review.images} />

                  {review.sellerReply && (
                    <div className="border-l-2 border-blue-200 bg-slate-50 rounded-r-lg px-4 py-3 text-sm">
                      <p className="font-semibold text-slate-800 mb-0.5">
                        Reply from the seller
                        {review.sellerRepliedAt && <span className="font-normal text-slate-500">, {longDate(review.sellerRepliedAt)}</span>}
                      </p>
                      <p className="text-slate-600 whitespace-pre-line break-words">{review.sellerReply}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    {review.isMine ? (
                      <>
                        {review.helpfulCount > 0 && <span className="text-xs text-slate-500">Helpful to {review.helpfulCount}</span>}
                        <button type="button" onClick={() => setIsWriting(true)} className="text-xs font-medium text-blue-600 hover:underline">Edit</button>
                        <button type="button" onClick={remove} className="text-xs font-medium text-red-600 hover:underline">Delete</button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => vote(review.id)}
                          aria-pressed={review.votedHelpful}
                          className={cn(
                            "inline-flex items-center gap-1.5 text-xs font-medium rounded-full border px-3 py-1 transition",
                            review.votedHelpful ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500 hover:bg-slate-50",
                          )}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" /> Helpful{review.helpfulCount > 0 && ` (${review.helpfulCount})`}
                        </button>
                        <ReportReviewButton reviewId={review.id} blocked={needLogin} />
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : filtered ? (
          <p className="py-8 text-center text-sm text-slate-500">No reviews match this filter.</p>
        ) : (
          <div className="text-center py-12 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
            <Star className="h-12 w-12 text-slate-300 mx-auto mb-3" />
            <h4 className="text-lg font-medium text-slate-900 mb-2">No reviews yet</h4>
            <p className="text-slate-500 text-sm">Reviews come from customers who bought and received this product.</p>
          </div>
        )}

        {query.hasNextPage && (
          <div className="text-center mt-8">
            <button
              type="button"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
              className="text-sm font-semibold text-blue-600 hover:underline disabled:opacity-50"
            >
              {query.isFetchingNextPage ? "Loading..." : "Show more reviews"}
            </button>
          </div>
        )}
      </div>

      {isWriting && (
        <ReviewDialog
          productName={productName}
          target={mine ? { reviewId: mine.id } : { productId }}
          initial={mine ?? undefined}
          onSaved={changed}
          onClose={() => setIsWriting(false)}
        />
      )}
    </section>
  );
}

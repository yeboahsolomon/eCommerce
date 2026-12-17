"use client";

import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Stars } from "@/components/product/ProductReviews";
import ReportReviewButton from "@/components/product/ReportReviewButton";
import ReviewPhotos from "@/components/product/ReviewPhotos";
import AnswerBox from "@/components/seller/AnswerBox";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import SellerList from "@/components/seller/SellerList";
import { FilterTabs, PageHeader, panelClass } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/date";
import { cn } from "@/lib/utils";

const FILTERS = ["all", "unanswered"] as const;

export default function SellerReviewsPage() {
  const refresh = useRefreshSeller();
  const filters = useUrlFilters();
  const { page } = filters;
  const filter = filters.oneOf("show", FILTERS);

  const query = useQuery({
    queryKey: ["seller-reviews", filter, page],
    queryFn: () => unwrap(api.getSellerProductReviews({ page, unanswered: filter === "unanswered" })),
    placeholderData: keepPreviousData,
  });

  const reply = async (id: string, text: string) => {
    const res = await api.replyToReview(id, text);
    if (!res.success) {
      toast.error(res.message || "Couldn't publish your reply");
      return false;
    }
    toast.success("Reply published");
    await refresh();
    return true;
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Reviews" description="What customers say about your products. Your reply shows under the review." />
      <FilterTabs
        label="Reviews to show"
        options={[{ value: "all", label: "All" }, { value: "unanswered", label: "Without a reply" }]}
        value={filter}
        onChange={(show) => filters.set({ show: show === "all" ? undefined : show })}
      />
      <SellerList
        what="your reviews"
        query={query}
        items={query.data?.reviews}
        empty={filter === "all"
          ? { icon: Star, title: "No reviews yet", text: "Customers can review a product once they have received it." }
          : { icon: Star, title: "Every review has a reply" }}
        page={page}
        totalPages={query.data?.pagination.pages}
        onPage={(next) => filters.set({ page: next })}
      >
        {(reviews) => (
          <ul className="space-y-3">
            {reviews.map((r) => (
              <li key={r.id} className={cn(panelClass, "space-y-3 p-5")}>
                <div className="space-y-1">
                  <Link href={`/product/${r.product.slug}`} target="_blank" className="text-sm text-blue-700 hover:underline">{r.product.name}</Link>
                  <Stars value={r.rating} />
                  {r.title && <p className="font-medium text-slate-900">{r.title}</p>}
                  {r.comment && <p className="whitespace-pre-line break-words text-sm text-slate-700">{r.comment}</p>}
                  <ReviewPhotos images={r.images} />
                  <p className="text-xs text-slate-600">
                    {r.user.firstName}, {shortDate(r.createdAt)}{r.isVerifiedPurchase && ", verified purchase"}
                  </p>
                  <ReportReviewButton reviewId={r.id} />
                </div>
                <AnswerBox value={r.sellerReply} label="Your reply" openWith="Reply" onSave={(text) => reply(r.id, text)} />
              </li>
            ))}
          </ul>
        )}
      </SellerList>
    </div>
  );
}

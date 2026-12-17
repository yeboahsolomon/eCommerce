"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Stars } from "@/components/product/ProductReviews";
import ReportReviewButton from "@/components/product/ReportReviewButton";
import ReviewPhotos from "@/components/product/ReviewPhotos";
import AnswerBox from "@/components/seller/AnswerBox";
import SellerList from "@/components/seller/SellerList";
import { api } from "@/lib/api";

type Filter = "all" | "unanswered";

export default function SellerReviewsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["seller-reviews", filter, page],
    queryFn: async () => {
      const res = await api.getSellerProductReviews({ page, unanswered: filter === "unanswered" });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
  });

  const reply = async (id: string, text: string) => {
    const res = await api.replyToReview(id, text);
    if (!res.success) {
      toast.error(res.message || "Couldn't publish your reply");
      return false;
    }
    toast.success("Reply published");
    await queryClient.invalidateQueries({ queryKey: ["seller-reviews"] });
    return true;
  };

  return (
    <SellerList<Filter>
      title="Reviews"
      subtitle="What customers say about your products. Your reply shows under the review."
      filters={[{ value: "all", label: "All" }, { value: "unanswered", label: "Without a reply" }]}
      filter={filter}
      onFilter={(f) => { setFilter(f); setPage(1); }}
      isLoading={isLoading}
      isError={isError}
      isEmpty={data?.reviews.length === 0}
      emptyText="There are no reviews here yet."
      page={page}
      totalPages={data?.pagination.pages ?? 1}
      onPage={setPage}
    >
      {data?.reviews.map((r) => (
        <li key={r.id} className="bg-white p-5 rounded-xl border border-slate-100 space-y-3">
          <div className="space-y-1">
            <Link href={`/product/${r.product.slug}`} className="text-sm text-blue-600 hover:underline">{r.product.name}</Link>
            <Stars value={r.rating} />
            {r.title && <p className="font-medium text-slate-900">{r.title}</p>}
            {r.comment && <p className="text-sm text-slate-600 whitespace-pre-line break-words">{r.comment}</p>}
            <ReviewPhotos images={r.images} />
            <p className="text-xs text-slate-500">
              {r.user.firstName}, {new Date(r.createdAt).toLocaleDateString("en-GB")}{r.isVerifiedPurchase && ", verified purchase"}
            </p>
            <ReportReviewButton reviewId={r.id} />
          </div>
          <AnswerBox value={r.sellerReply} label="Your reply" onSave={(text) => reply(r.id, text)} />
        </li>
      ))}
    </SellerList>
  );
}

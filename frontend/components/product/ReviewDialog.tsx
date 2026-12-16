"use client";

import { useState } from "react";
import { Loader2, Star, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const MIN_COMMENT = 10;
const MIN_TITLE = 3;

interface ReviewDialogProps {
  /** The product, or the seller when rating a seller. */
  productName: string;
  /** Write a new review for this product or seller, or edit an existing one. */
  target: { productId: string } | { reviewId: string } | { sellerId: string };
  initial?: { rating: number; title?: string | null; comment?: string | null };
  onSaved: () => void;
  onClose: () => void;
}

/** Star rating plus an optional title and text. Mount it to open it. */
export default function ReviewDialog({ productName, target, initial, onSaved, onClose }: ReviewDialogProps) {
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [saving, setSaving] = useState(false);
  const editing = "reviewId" in target;
  const forSeller = "sellerId" in target;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) return toast.error("Choose a star rating");
    const data = { rating, title: title.trim() || undefined, comment: comment.trim() || undefined };
    if (data.title && data.title.length < MIN_TITLE) return toast.error(`The title needs at least ${MIN_TITLE} characters`);
    if (data.comment && data.comment.length < MIN_COMMENT) return toast.error(`The review needs at least ${MIN_COMMENT} characters`);

    setSaving(true);
    const res = "reviewId" in target
      ? await api.updateReview(target.reviewId, data)
      : "sellerId" in target
        ? await api.submitSellerReview(target.sellerId, { rating, comment: data.comment })
        : await api.submitReview(target.productId, data);
    setSaving(false);
    if (!res.success) return toast.error(res.message || "Couldn't save your review");
    toast.success(editing ? "Review updated" : "Thank you for your review!");
    onSaved();
    onClose();
  };

  const heading = editing ? "Edit your review" : forSeller ? "Rate this seller" : "Write a review";
  const field =
    "w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-600";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="bg-white rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{heading}</h3>
            <p className="text-sm text-slate-500 line-clamp-1">{productName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div role="radiogroup" aria-label="Rating" className="flex gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={rating === star}
              aria-label={`${star} star${star > 1 ? "s" : ""}`}
              autoFocus={star === 1}
              onClick={() => setRating(star)}
              className="p-1 rounded focus-visible:ring-2 focus-visible:ring-blue-600 outline-none"
            >
              <Star className={cn("h-8 w-8", star <= rating ? "fill-yellow-400 text-yellow-400" : "text-slate-300")} />
            </button>
          ))}
        </div>

        {!forSeller && (
          <label className="block text-sm font-medium text-slate-700 space-y-1.5">
            <span>Title <span className="font-normal text-slate-400">(optional)</span></span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className={field} />
          </label>
        )}
        <label className="block text-sm font-medium text-slate-700 space-y-1.5">
          <span>Your review <span className="font-normal text-slate-400">(optional)</span></span>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="What did you like or dislike?"
            className={cn(field, "resize-none")}
          />
        </label>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 inline-flex items-center gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editing ? "Save changes" : "Submit review"}
          </button>
        </div>
      </form>
    </div>
  );
}

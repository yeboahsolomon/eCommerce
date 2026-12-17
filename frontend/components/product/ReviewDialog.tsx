"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ImagePlus, Loader2, Star, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

// The server checks these limits again (reviews.routes.ts).
const MIN_TITLE = 3;
const MAX_COMMENT = 1000;
const MAX_PHOTOS = 4;
const MAX_PHOTO_MB = 5;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const RATING_WORDS = ["Choose a rating", "Poor", "Fair", "Good", "Very good", "Excellent"];

interface ReviewDialogProps {
  /** The product, or the seller when rating a seller. */
  productName: string;
  /** Write a new review for this product or seller, or edit an existing one. */
  target: { productId: string } | { reviewId: string } | { sellerId: string; editing?: boolean };
  initial?: { rating: number; title?: string | null; comment?: string | null; images?: string[] };
  onSaved: () => void;
  onClose: () => void;
}

/** Already stored, or picked just now and uploaded when the review is sent. */
interface Photo {
  url: string;
  file?: File;
}

/** Star rating plus an optional title, text and photos. Mount it to open it. */
export default function ReviewDialog({ productName, target, initial, onSaved, onClose }: ReviewDialogProps) {
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [hovered, setHovered] = useState(0);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [photos, setPhotos] = useState<Photo[]>(() => (initial?.images ?? []).map((url) => ({ url })));
  const [saving, setSaving] = useState(false);
  const previews = useRef<string[]>([]);
  const forSeller = "sellerId" in target;
  const editing = "reviewId" in target || ("sellerId" in target && !!target.editing);
  const minComment = forSeller ? 5 : 10;

  useEffect(() => {
    const made = previews.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const addPhotos = (files: File[]) => {
    const good = files.filter((file) => {
      if (!PHOTO_TYPES.includes(file.type)) toast.error(`${file.name} isn't a JPG, PNG or WebP photo`);
      else if (file.size > MAX_PHOTO_MB * 1024 * 1024) toast.error(`${file.name} is larger than ${MAX_PHOTO_MB} MB`);
      else return true;
      return false;
    });
    const room = MAX_PHOTOS - photos.length;
    if (good.length > room) toast.error(`You can add up to ${MAX_PHOTOS} photos`);
    const added = good.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }));
    previews.current.push(...added.map((photo) => photo.url));
    setPhotos([...photos, ...added]);
  };

  /** Uploads what is new. Done photos are remembered, so trying again doesn't send them twice. */
  const uploadPhotos = async () => {
    const done = [...photos];
    for (const [i, photo] of done.entries()) {
      if (!photo.file) continue;
      const res = await api.uploadImage(photo.file, "review");
      if (!res.success || !res.data) {
        setPhotos(done);
        toast.error(res.message || "Couldn't upload a photo. Please try again.");
        return null;
      }
      done[i] = { url: res.data.url };
    }
    setPhotos(done);
    return done.map((photo) => photo.url);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (rating === 0) return toast.error("Choose a star rating");
    const data = { rating, title: title.trim(), comment: comment.trim() };
    if (data.title && data.title.length < MIN_TITLE) return toast.error(`The title needs at least ${MIN_TITLE} characters`);
    if (data.comment && data.comment.length < minComment) return toast.error(`The text needs at least ${minComment} characters`);

    setSaving(true);
    try {
      let res;
      if ("sellerId" in target) {
        const save = target.editing ? api.updateSellerReview : api.submitSellerReview;
        res = await save(target.sellerId, { rating, comment: data.comment });
      } else {
        const images = await uploadPhotos();
        if (!images) return;
        res = "reviewId" in target
          ? await api.updateReview(target.reviewId, { ...data, images })
          : await api.submitReview(target.productId, { ...data, images });
      }
      if (!res.success) return toast.error(res.message || "Couldn't save your review");
      toast.success(editing ? "Your changes are saved" : "Thank you for your review!");
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const heading = forSeller ? (editing ? "Edit your rating" : "Rate this seller") : editing ? "Edit your review" : "Write a review";
  const field =
    "w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-600";
  const shown = hovered || rating;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50" onClick={() => !saving && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && !saving && onClose()}
        className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{heading}</h3>
            <p className="text-sm text-slate-500 line-clamp-1">{productName}</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div role="radiogroup" aria-label="Rating" className="flex gap-1" onMouseLeave={() => setHovered(0)}>
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={rating === star}
                aria-label={`${star} star${star > 1 ? "s" : ""}`}
                autoFocus={star === 1}
                onClick={() => setRating(star)}
                onMouseEnter={() => setHovered(star)}
                className="p-1 rounded focus-visible:ring-2 focus-visible:ring-blue-600 outline-none"
              >
                <Star className={cn("h-8 w-8", star <= shown ? "fill-yellow-400 text-yellow-400" : "text-slate-300")} />
              </button>
            ))}
          </div>
          <span className="text-sm font-medium text-slate-500">{RATING_WORDS[shown]}</span>
        </div>

        {!forSeller && (
          <label className="block text-sm font-medium text-slate-700 space-y-1.5">
            <span>Title <span className="font-normal text-slate-400">(optional)</span></span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Sum it up in a few words" className={field} />
          </label>
        )}
        <label className="block text-sm font-medium text-slate-700 space-y-1.5">
          <span className="flex justify-between">
            <span>{forSeller ? "Your comment" : "Your review"} <span className="font-normal text-slate-400">(optional)</span></span>
            <span className="font-normal text-slate-400">{comment.length}/{MAX_COMMENT}</span>
          </span>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={MAX_COMMENT}
            rows={4}
            placeholder={forSeller ? "How were the delivery and the service?" : "What did you like or dislike?"}
            className={cn(field, "resize-none")}
          />
        </label>

        {!forSeller && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-slate-700">Photos <span className="font-normal text-slate-400">(optional, up to {MAX_PHOTOS})</span></p>
            <div className="flex flex-wrap gap-2">
              {photos.map((photo, i) => (
                <div key={photo.url} className="relative h-16 w-16">
                  <Image src={photo.url} alt={`Photo ${i + 1}`} fill sizes="64px" unoptimized={!!photo.file} className="rounded-lg border border-slate-200 object-cover" />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setPhotos(photos.filter((p) => p !== photo))}
                    aria-label={`Remove photo ${i + 1}`}
                    className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-800 p-0.5 text-white hover:bg-red-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <label className="flex h-16 w-16 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-slate-400 hover:border-blue-500 hover:text-blue-600 focus-within:ring-2 focus-within:ring-blue-600">
                  <ImagePlus className="h-5 w-5" />
                  <span className="sr-only">Add photos</span>
                  <input
                    type="file"
                    accept={PHOTO_TYPES.join(",")}
                    multiple
                    disabled={saving}
                    className="sr-only"
                    onChange={(e) => {
                      addPhotos([...(e.target.files ?? [])]);
                      e.target.value = ""; // so the same photo can be picked again
                    }}
                  />
                </label>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 inline-flex items-center gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editing ? "Save changes" : forSeller ? "Submit rating" : "Submit review"}
          </button>
        </div>
      </form>
    </div>
  );
}

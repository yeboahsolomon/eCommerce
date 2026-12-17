"use client";

import { useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, X } from "lucide-react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { MAX_IMAGES } from "./schema";

const MAX_BYTES = 5 * 1024 * 1024;

const REJECTED: Record<string, string> = {
  "file-too-large": "is bigger than 5 MB",
  "file-invalid-type": "isn't a JPG, PNG or WebP picture",
};

/** Photos of a product, cover first. Adds, removes and reorders them. */
export default function PhotoPicker({ images, onChange, onBusy, error }: {
  images: string[];
  /** Given the latest list, because uploads finish while other photos may change */
  onChange: (update: (images: string[]) => string[]) => void;
  onBusy: (busy: boolean) => void;
  error?: string;
}) {
  const [uploading, setUploading] = useState(0);
  const room = MAX_IMAGES - images.length;

  const upload = async (files: File[], rejected: FileRejection[]) => {
    rejected.forEach(({ file, errors }) => toast.error(`${file.name} ${REJECTED[errors[0]?.code] ?? "can't be used"}`));
    if (files.length > room) toast.error(`A product can have ${MAX_IMAGES} photos, so only the first ${room} were added`);
    const chosen = files.slice(0, room);
    if (!chosen.length) return;

    setUploading(chosen.length);
    onBusy(true);
    const results = await Promise.all(chosen.map((file) => api.uploadImage(file, "product")));
    setUploading(0);
    onBusy(false);

    const added = results.flatMap((res) => (res.success && res.data ? [res.data.url] : []));
    const failed = results.find((res) => !res.success);
    if (failed) toast.error(`${chosen.length - added.length} of ${chosen.length} photos didn't upload. ${failed.message ?? ""}`);
    if (added.length) onChange((current) => [...current, ...added]);
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: upload,
    accept: { "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] },
    maxSize: MAX_BYTES,
    disabled: uploading > 0 || room <= 0,
  });

  const move = (from: number, to: number) =>
    onChange((current) => {
      const next = [...current];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  const tool = "rounded-md bg-white p-2 text-slate-800 shadow hover:bg-slate-100 disabled:opacity-40";

  return (
    <div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]">
        {images.map((url, i) => (
          <li key={url} className="relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
            <Image src={url} alt={i === 0 ? "Cover photo" : `Photo ${i + 1}`} fill sizes="(max-width: 640px) 50vw, 160px" className="object-cover" unoptimized />
            {i === 0 && <span className="absolute left-2 top-2 rounded bg-blue-950 px-2 py-0.5 text-xs font-medium text-white">Cover</span>}
            <button type="button" onClick={() => onChange((current) => current.filter((_, at) => at !== i))} aria-label={`Remove photo ${i + 1}`} className={cn(tool, "absolute right-2 top-2 hover:text-red-700")}>
              <X className="h-4 w-4" />
            </button>
            {images.length > 1 && (
              <div className="absolute inset-x-2 bottom-2 flex justify-between">
                <button type="button" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move photo ${i + 1} forward`} className={tool}><ChevronLeft className="h-4 w-4" /></button>
                <button type="button" disabled={i === images.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move photo ${i + 1} back`} className={tool}><ChevronRight className="h-4 w-4" /></button>
              </div>
            )}
          </li>
        ))}
        {room > 0 && (
          <li className={cn(images.length === 0 && "col-span-full")}>
            <div
              {...getRootProps({ "aria-label": "Add photos", role: "button" })}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-3 text-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
                images.length ? "aspect-square" : "py-10",
                isDragActive ? "border-blue-600 bg-blue-50" : error ? "border-red-400" : "border-slate-300 hover:border-blue-500 hover:bg-slate-50",
              )}
            >
              <input {...getInputProps({ "aria-label": "Choose photos" })} />
              {uploading ? <Loader2 className="h-6 w-6 animate-spin text-blue-600" /> : <ImagePlus className="h-6 w-6 text-slate-500" aria-hidden="true" />}
              <span className="font-medium text-slate-800">{uploading ? `Uploading ${uploading}…` : "Add photos"}</span>
            </div>
          </li>
        )}
      </ul>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-red-600">{error}</p>}
      <p className="mt-3 text-sm text-slate-600">Up to {MAX_IMAGES} photos: JPG, PNG or WebP, 5 MB each. The first one is the cover shoppers see in lists.</p>
    </div>
  );
}

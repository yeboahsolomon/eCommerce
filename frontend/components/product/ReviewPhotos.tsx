"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

/** A review's photos as small squares; a click shows them large. */
export default function ReviewPhotos({ images }: { images: string[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) return null;
  return (
    <>
      <ul className="flex flex-wrap gap-2 pt-1">
        {images.map((url, i) => (
          <li key={url}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-label={`Show photo ${i + 1} of ${images.length}`}
              className="relative block h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 transition hover:opacity-85 focus-visible:ring-2 focus-visible:ring-blue-600 outline-none"
            >
              <Image src={url} alt="" fill sizes="80px" className="object-cover" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && <Viewer images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

const control = "absolute rounded-full bg-black/60 p-2 text-white hover:bg-black/80";

function Viewer({ images, index, onIndex, onClose }: { images: string[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  // A native dialog: on top of everything, keeps the focus inside, closes with Escape.
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const go = (by: number) => onIndex((index + by + images.length) % images.length);

  return (
    <dialog
      ref={ref}
      aria-label="Review photo"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(-1);
        if (e.key === "ArrowRight") go(1);
      }}
      className="m-auto h-[85vh] w-[92vw] max-w-3xl overflow-hidden rounded-xl bg-slate-950 backdrop:bg-black/80"
    >
      <Image src={images[index]} alt={`Customer photo ${index + 1} of ${images.length}`} fill sizes="92vw" className="pointer-events-none object-contain" />
      <button type="button" onClick={onClose} aria-label="Close" className={`${control} right-3 top-3`}><X className="h-5 w-5" /></button>
      {images.length > 1 && (
        <>
          <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`${control} left-3 top-1/2 -translate-y-1/2`}><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`${control} right-3 top-1/2 -translate-y-1/2`}><ChevronRight className="h-5 w-5" /></button>
        </>
      )}
    </dialog>
  );
}

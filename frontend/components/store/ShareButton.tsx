"use client";

import { Share2 } from "lucide-react";
import { toast } from "sonner";

/** Opens the phone's share menu; computers without one copy the link. */
export default function ShareButton({ title }: { title: string }) {
  const share = async () => {
    // Without the filters or page someone is looking at
    const url = window.location.origin + window.location.pathname;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch (error) {
      // Closing the share menu is not a problem
      if ((error as Error).name !== "AbortError") toast.error("Couldn't share. Copy the address from your browser instead.");
    }
  };
  return (
    <button type="button" onClick={share} className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
      <Share2 className="h-4 w-4" aria-hidden="true" /> Share
    </button>
  );
}

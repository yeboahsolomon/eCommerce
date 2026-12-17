"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import ReportDialog from "@/components/ReportDialog";
import { api } from "@/lib/api";

const REASONS = ["Spam or advertising", "Fake review", "Offensive or abusive", "Shows private information", "Not about this product", "Other"];

/** Asks the admins to check a review. `blocked` can stop the click first (e.g. to sign in). */
export default function ReportReviewButton({ reviewId, blocked }: { reviewId: string; blocked?: () => boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => !blocked?.() && setOpen(true)}
        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-600"
      >
        <Flag className="h-3.5 w-3.5" /> Report
      </button>
      {open && (
        <ReportDialog
          title="Report this review"
          reasons={REASONS}
          onClose={() => setOpen(false)}
          onSubmit={async ({ reason, description }) => {
            const res = await api.reportReview(reviewId, { reason, description });
            if (res.success) toast.success("Thank you. Our team will check this review.");
            else toast.error(res.message || "Couldn't send your report");
            return res.success;
          }}
        />
      )}
    </>
  );
}

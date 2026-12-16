"use client";

import { useState } from "react";
import { toast } from "sonner";
import ReportDialog from "@/components/ReportDialog";
import { api } from "@/lib/api";

const REASONS = ["Damaged or faulty item", "Wrong item received", "Not as described", "Missing parts", "Changed my mind", "Other"];

export interface ReturnableItem {
  id: string;
  name: string;
  /** How many the buyer can still send back */
  left: number;
}

interface ReturnDialogProps {
  orderId: string;
  sellerOrderId: string;
  sellerName: string;
  items: ReturnableItem[];
  onSent: () => void;
  onClose: () => void;
}

/** Choose which items to send back to one seller, how many, and why. */
export default function ReturnDialog({ orderId, sellerOrderId, sellerName, items, onSent, onClose }: ReturnDialogProps) {
  // With a single item there is nothing to choose.
  const [chosen, setChosen] = useState<Record<string, number>>(items.length === 1 ? { [items[0].id]: items[0].left } : {});

  return (
    <ReportDialog
      title={`Return items to ${sellerName}`}
      question="Why are you returning them?"
      submitLabel="Request return"
      reasons={REASONS}
      minDetails={10}
      onClose={onClose}
      onSubmit={async ({ reason, description }) => {
        const picked = Object.entries(chosen).filter(([, quantity]) => quantity > 0);
        if (picked.length === 0) {
          toast.error("Choose at least one item to return");
          return false;
        }
        const res = await api.requestReturn(orderId, {
          sellerOrderId, reason, details: description,
          items: picked.map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
        });
        if (!res.success) {
          toast.error(res.message || "Couldn't send your request");
          return false;
        }
        toast.success("Return requested. We will tell you when the seller answers.");
        onSent();
        return true;
      }}
    >
      <fieldset className="space-y-2 max-h-52 overflow-y-auto">
        <legend className="text-sm font-medium text-slate-700 mb-1.5">Which items?</legend>
        {items.map((item) => {
          const quantity = chosen[item.id] ?? 0;
          return (
            <div key={item.id} className="flex items-center gap-3 text-sm">
              <label className="flex items-center gap-2 flex-1 min-w-0 text-slate-900">
                <input
                  type="checkbox"
                  checked={quantity > 0}
                  onChange={(e) => setChosen({ ...chosen, [item.id]: e.target.checked ? item.left : 0 })}
                  className="h-4 w-4 shrink-0 rounded border-slate-300"
                />
                <span className="truncate">{item.name}</span>
              </label>
              {quantity > 0 && item.left > 1 && (
                <select
                  aria-label={`How many of ${item.name}`}
                  value={quantity}
                  onChange={(e) => setChosen({ ...chosen, [item.id]: Number(e.target.value) })}
                  className="border border-slate-200 rounded-lg px-2 py-1 bg-white text-slate-900"
                >
                  {Array.from({ length: item.left }, (_, i) => <option key={i} value={i + 1}>{i + 1} of {item.left}</option>)}
                </select>
              )}
            </div>
          );
        })}
      </fieldset>
    </ReportDialog>
  );
}

"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";

interface ReportDialogProps {
  title: string;
  reasons: string[];
  /** Shown only when there is more than one, e.g. the stores in an order. */
  targets?: { label: string; options: { id: string; name: string }[] };
  /** Characters the details must have; 0 makes them optional. */
  minDetails?: number;
  question?: string;
  submitLabel?: string;
  /** Resolves to true when the report was saved, which closes the dialog. */
  onSubmit: (report: { targetId: string; reason: string; description: string }) => Promise<boolean>;
  onClose: () => void;
  /** Extra fields, shown before the reason */
  children?: React.ReactNode;
}

const field =
  "w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-900 bg-white outline-none focus:ring-2 focus:ring-blue-600";

/** Small form for telling the admins about a problem (an order, a listing). Mount it to open it. */
export default function ReportDialog({ title, reasons, targets, minDetails = 0, question = "What is wrong?", submitLabel = "Send report", onSubmit, onClose, children }: ReportDialogProps) {
  const [targetId, setTargetId] = useState(targets?.options[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    const saved = await onSubmit({ targetId, reason, description: description.trim() }).catch(() => false);
    setSending(false);
    if (saved) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="bg-white rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        {targets && targets.options.length > 1 && (
          <label className="block text-sm font-medium text-slate-700 space-y-1.5">
            <span>{targets.label}</span>
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)} className={field}>
              {targets.options.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        )}

        {children}

        <label className="block text-sm font-medium text-slate-700 space-y-1.5">
          <span>{question}</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus className={field}>
            <option value="" disabled>Choose a reason</option>
            {reasons.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>

        <label className="block text-sm font-medium text-slate-700 space-y-1.5">
          <span>Details {minDetails === 0 && <span className="font-normal text-slate-400">(optional)</span>}</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required={minDetails > 0}
            minLength={minDetails || undefined}
            maxLength={2000}
            rows={4}
            placeholder="Tell us what happened"
            className={`${field} resize-none`}
          />
        </label>

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg">
            Cancel
          </button>
          <button type="submit" disabled={sending} className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 inline-flex items-center gap-2">
            {sending && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

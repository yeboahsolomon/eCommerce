"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

interface AnswerBoxProps {
  /** The answer already published, if any. */
  value: string | null;
  label: string;
  onSave: (text: string) => Promise<boolean>;
}

/** Shows a published answer with an Edit button, or a box to write one. */
export default function AnswerBox({ value, label, onSave }: AnswerBoxProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value ?? "");
  const [saving, setSaving] = useState(false);

  if (value && !editing) {
    return (
      <div className="border-l-2 border-blue-200 bg-slate-50 rounded-r-lg px-4 py-3 text-sm">
        <p className="text-slate-700 whitespace-pre-line break-words">{value}</p>
        <button type="button" onClick={() => { setText(value); setEditing(true); }} className="mt-1 text-blue-600 font-medium hover:underline">
          Edit
        </button>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const saved = await onSave(text.trim());
    setSaving(false);
    if (saved) setEditing(false);
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        required
        minLength={2}
        maxLength={1000}
        rows={2}
        aria-label={label}
        placeholder={`${label} (everyone can see this)`}
        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-600"
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || text.trim().length < 2}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-2"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Publish
        </button>
        {editing && (
          <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

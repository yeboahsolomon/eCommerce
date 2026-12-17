"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { buttonPrimary, buttonSecondary, textareaClass } from "./ui";

interface AnswerBoxProps {
  /** The answer already published, if any. */
  value: string | null;
  label: string;
  /** Shows this button first, instead of an empty box right away. */
  openWith?: string;
  onSave: (text: string) => Promise<boolean>;
}

/** Shows a published answer with an Edit button, or a box to write one. */
export default function AnswerBox({ value, label, openWith, onSave }: AnswerBoxProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value ?? "");
  const [saving, setSaving] = useState(false);

  if (value && !editing) {
    return (
      <div className="border-l-2 border-blue-200 bg-slate-50 rounded-r-lg px-4 py-3 text-sm">
        <p className="text-slate-700 whitespace-pre-line break-words">{value}</p>
        <button type="button" onClick={() => { setText(value); setEditing(true); }} className="-mb-2 py-2 pr-4 text-blue-700 font-medium hover:underline">
          Edit
        </button>
      </div>
    );
  }

  if (!value && openWith && !editing) {
    return <button type="button" onClick={() => setEditing(true)} className={buttonSecondary}>{openWith}</button>;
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
        autoFocus={editing}
        required
        minLength={2}
        maxLength={1000}
        rows={2}
        aria-label={label}
        placeholder={`${label} (everyone can see this)`}
        className={textareaClass}
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || text.trim().length < 2}
          className={buttonPrimary}
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Publish
        </button>
        {editing && (
          <button type="button" onClick={() => setEditing(false)} className={buttonSecondary}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

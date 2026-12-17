"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { useDebouncedCallback } from "use-debounce";

/** Searches while typing, after a short pause. */
export default function SearchBox({ value, onSearch, placeholder }: { value: string; onSearch: (text: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  const [sent, setSent] = useState(value);
  const search = useDebouncedCallback((next: string) => {
    setSent(next);
    onSearch(next);
  }, 400);
  // The search was changed from outside, such as by a link: show it. What is
  // being typed here is left alone.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) {
      setSent(value);
      setText(value);
    }
  }
  return (
    <div className="relative w-full sm:max-w-sm">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input
        type="search"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          search(e.target.value.trim());
        }}
        aria-label={placeholder}
        placeholder={placeholder}
        maxLength={100}
        className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-base text-slate-900 sm:text-sm placeholder:text-slate-500 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
    </div>
  );
}

"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

/** Page numbers with ellipses: 1 … 4 5 6 … 12 */
export function pageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | "...")[] = [1];
  if (current > 3) pages.push("...");
  for (let i = Math.max(2, current - 1); i <= Math.min(total - 1, current + 1); i++) pages.push(i);
  if (current < total - 2) pages.push("...");
  pages.push(total);
  return pages;
}

export default function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  const btn =
    "flex items-center gap-1 min-h-11 px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all";

  return (
    <nav className="flex items-center justify-center gap-2 mt-10 mb-4" aria-label="Pagination">
      <button onClick={() => onChange(page - 1)} disabled={page <= 1} className={btn}>
        <ChevronLeft className="h-4 w-4" />
        <span className="sr-only sm:not-sr-only">Previous</span>
      </button>
      <span className="px-3 text-sm font-medium text-slate-700 sm:hidden">Page {page} of {totalPages}</span>
      <div className="hidden items-center gap-1 sm:flex">
        {pageNumbers(page, totalPages).map((n, i) =>
          n === "..." ? (
            <span key={`gap-${i}`} className="w-10 h-10 flex items-center justify-center text-slate-400 text-sm">
              …
            </span>
          ) : (
            <button
              key={n}
              onClick={() => onChange(n)}
              aria-current={n === page ? "page" : undefined}
              className={`w-10 h-10 rounded-xl text-sm font-semibold transition-all ${
                n === page
                  ? "bg-slate-900 text-white shadow-md"
                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {n}
            </button>
          ),
        )}
      </div>
      <button onClick={() => onChange(page + 1)} disabled={page >= totalPages} className={btn}>
        <span className="sr-only sm:not-sr-only">Next</span>
        <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
}

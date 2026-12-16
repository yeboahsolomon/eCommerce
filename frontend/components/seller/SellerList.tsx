"use client";

import { Loader2 } from "lucide-react";
import Pagination from "@/components/listing/Pagination";
import { cn } from "@/lib/utils";

interface SellerListProps<F extends string> {
  title: string;
  subtitle: string;
  filters: { value: F; label: string }[];
  filter: F;
  onFilter: (value: F) => void;
  isLoading: boolean;
  isError: boolean;
  isEmpty: boolean;
  emptyText: string;
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  children: React.ReactNode;
}

/** Heading, filter tabs, loading/empty states and paging shared by seller list pages. */
export default function SellerList<F extends string>(p: SellerListProps<F>) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{p.title}</h1>
        <p className="text-slate-500">{p.subtitle}</p>
      </div>
      <div className="bg-white p-4 rounded-xl border border-slate-100 flex gap-3 overflow-x-auto">
        {p.filters.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={p.filter === f.value}
            onClick={() => p.onFilter(f.value)}
            className={cn(
              "px-4 py-2 rounded-lg text-sm font-bold whitespace-nowrap transition-colors",
              p.filter === f.value ? "bg-blue-600 text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {p.isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : p.isError || p.isEmpty ? (
        <p className="bg-white p-12 rounded-xl border border-slate-100 text-center text-slate-500">
          {p.isError ? "We couldn't load this list. Please refresh the page." : p.emptyText}
        </p>
      ) : (
        <ul className="space-y-4">{p.children}</ul>
      )}
      <Pagination page={p.page} totalPages={p.totalPages} onChange={p.onPage} />
    </div>
  );
}

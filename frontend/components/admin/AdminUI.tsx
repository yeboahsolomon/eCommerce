'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { orderStatusColor, orderStatusLabel } from '@/lib/order-status-colors';

// Small building blocks shared by the admin pages.

export const formatPesewas = (pesewas: number) =>
  `₵${(pesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** The status of an order in words, with the colour the charts use for it. */
export function OrderStatusBadge({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-700/60 text-xs font-medium text-slate-200 whitespace-nowrap">
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: orderStatusColor(status) }} />
      {orderStatusLabel(status)}
    </span>
  );
}

/** A titled box on a detail page. */
export function AdminCard({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-slate-800 rounded-xl border border-slate-700/50 p-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** "Label   value" line. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="text-slate-500 whitespace-nowrap">{label}</span>
      <span className="text-slate-200 text-right break-words min-w-0">{children}</span>
    </div>
  );
}

/** Grey placeholder rows in the shape of a table, shown while the first page of data loads. */
export function TableSkeleton({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="h-10 bg-slate-700/30" />
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-4 border-t border-slate-700/30">
          {Array.from({ length: cols }, (_, c) => (
            <div
              key={c}
              className={`h-3 rounded bg-slate-700/60 ${c === 0 ? 'w-1/4' : 'flex-1'} ${c === cols - 1 ? 'max-w-16' : ''}`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Placeholder cards (stats, charts) while their data loads. */
export function CardSkeleton({ className = 'h-28' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-slate-800 border border-slate-700/50 ${className}`} aria-hidden="true" />;
}

/** A failed load, with a way to try again. */
export function QueryErrorBanner({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong while loading this page.';
  return (
    <div role="alert" className="mb-5 flex items-center gap-3 p-4 rounded-lg border border-red-500/30 bg-red-500/10 text-sm text-red-300">
      <AlertTriangle className="h-4 w-4 flex-shrink-0" />
      <span className="flex-1">Couldn&apos;t load this data: {message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-500/20 hover:bg-red-500/30 text-red-200 font-medium transition"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      )}
    </div>
  );
}

/** Thin bar across the top of a card while newer data is on its way (old data stays visible). */
export function FetchingBar({ active }: { active: boolean }) {
  return (
    <div className={`h-0.5 w-full overflow-hidden ${active ? 'opacity-100' : 'opacity-0'} transition-opacity`} aria-hidden="true">
      <div className="h-full w-1/3 bg-blue-500/70 animate-[admin-progress_1s_ease-in-out_infinite]" />
    </div>
  );
}

/** Previous / next with "Page x of y (n total)". Hidden when there is only one page. */
export function AdminPagination({
  page,
  pages,
  total,
  onPageChange,
}: {
  page: number;
  pages: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-slate-700/30">
      <p className="text-xs text-slate-500">
        Page {page} of {pages} ({total.toLocaleString()} total)
      </p>
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label="Previous page"
          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-700 rounded disabled:opacity-30 disabled:cursor-not-allowed transition"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(pages, page + 1))}
          disabled={page >= pages}
          aria-label="Next page"
          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-700 rounded disabled:opacity-30 disabled:cursor-not-allowed transition"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

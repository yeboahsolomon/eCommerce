"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import Pagination from "@/components/listing/Pagination";
import { EmptyState, ListLoading, LoadError } from "./ui";

interface SellerListProps<T> {
  /** For "We couldn't load ..." */
  what: string;
  query: { isError: boolean; refetch: () => void };
  /** Undefined while loading */
  items: T[] | undefined;
  empty: { icon: LucideIcon; title: string; text?: string; action?: ReactNode };
  page: number;
  totalPages: number | undefined;
  onPage: (page: number) => void;
  children: (items: T[]) => ReactNode;
}

/** The loading, failed, empty and filled states of a dashboard list, with its page numbers. */
export default function SellerList<T>({ what, query, items, empty, page, totalPages = 1, onPage, children }: SellerListProps<T>) {
  if (!items) return query.isError ? <LoadError what={what} onRetry={query.refetch} /> : <ListLoading />;
  if (!items.length && page > 1 && page > totalPages) {
    // The last item of the last page was just dealt with.
    return <EmptyState icon={empty.icon} title="Nothing on this page any more" action={<button type="button" onClick={() => onPage(1)} className="font-medium text-blue-700 hover:underline">Go to the first page</button>} />;
  }
  if (!items.length) return <EmptyState icon={empty.icon} title={empty.title} action={empty.action}>{empty.text}</EmptyState>;
  return (
    <>
      {children(items)}
      <Pagination page={page} totalPages={totalPages} onChange={onPage} />
    </>
  );
}

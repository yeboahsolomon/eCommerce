"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Flag, MessageSquare, Search, Star } from "lucide-react";
import { toast } from "sonner";
import { AdminPagination, FetchingBar, QueryErrorBanner, TableSkeleton, formatDateTime } from "@/components/admin/AdminUI";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import UrlFilters from "@/components/admin/UrlFilters";
import { adminQueries, useDebouncedValue, useResetPageOn } from "@/lib/admin-queries";
import { api } from "@/lib/api";
import type { ApiResponse } from "@/lib/api/client";
import type { AdminReview, AdminReviewKind } from "@/types/admin";

const PAGE_SIZE = 20;
const KINDS: { value: AdminReviewKind; label: string }[] = [
  { value: "products", label: "Products" },
  { value: "stores", label: "Stores" },
];
const STATUSES = [
  { value: "all", label: "All" },
  { value: "reported", label: "Reported" },
  { value: "visible", label: "In store" },
  { value: "hidden", label: "Hidden" },
];

function Segments<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 bg-slate-800 border border-slate-700 rounded-lg p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
            value === o.value ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white hover:bg-slate-700"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const button = "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors disabled:opacity-50";

function Reviews({ initialStatus }: { initialStatus: string }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<AdminReviewKind>("products");
  const [status, setStatus] = useState(initialStatus);
  const [rating, setRating] = useState("");
  const [searchText, setSearchText] = useState("");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toHide, setToHide] = useState<AdminReview | null>(null);
  const search = useDebouncedValue(searchText.trim());
  useResetPageOn(`${kind}|${status}|${rating}|${search}`, setPage);

  const query = useQuery(adminQueries.reviews(kind, {
    page, limit: PAGE_SIZE, status: status === "all" ? undefined : status, rating: rating || undefined, search: search || undefined,
  }));
  const reviews = query.data?.reviews ?? [];
  const pagination = query.data?.pagination;
  const pages = pagination?.pages ?? 1;
  if (pagination && page > 1 && page > pages) setPage(Math.max(1, pages)); // the last one on this page left the list

  const run = async (id: string, request: Promise<ApiResponse<unknown>>, done: string) => {
    setBusyId(id);
    const res = await request;
    setBusyId(null);
    if (res.success) toast.success(done);
    else toast.error(res.message || "Failed to save the change");
    void queryClient.invalidateQueries({ queryKey: ["admin", "reviews"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "badges"] });
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Reviews</h1>
        <p className="text-slate-400 text-sm">
          What customers say about products and stores. Hide a review that breaks the rules; a low rating alone isn&apos;t a reason.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="search"
            placeholder={kind === "products" ? "Text, product or customer" : "Text, store or customer"}
            aria-label="Search reviews"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
        <Segments
          label="Products or stores"
          options={KINDS}
          value={kind}
          onChange={(k) => {
            setKind(k);
            if (k === "stores" && status === "reported") setStatus("all"); // only product reviews can be reported
          }}
        />
        <Segments label="Status" options={kind === "stores" ? STATUSES.filter((s) => s.value !== "reported") : STATUSES} value={status} onChange={setStatus} />
        <select
          value={rating}
          onChange={(e) => setRating(e.target.value)}
          aria-label="Stars"
          className="px-3 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">Any rating</option>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 && "s"}</option>)}
        </select>
      </div>

      {query.isError && <QueryErrorBanner error={query.error} onRetry={() => void query.refetch()} />}

      <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
        <FetchingBar active={query.isFetching && !query.isPending} />
        {query.isPending ? (
          <TableSkeleton cols={3} />
        ) : reviews.length === 0 ? (
          <div className="text-center py-12">
            <MessageSquare className="h-10 w-10 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400">{status === "reported" ? "No reported reviews. All clear." : "No reviews found"}</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-700/50">
            {reviews.map((r) => {
              const busy = busyId === r.id;
              return (
                <li key={r.id} className="p-5 flex flex-col md:flex-row gap-4 md:gap-8">
                  <div className="flex-1 min-w-0 space-y-2 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1 font-semibold text-white" aria-label={`${r.rating} out of 5 stars`}>
                        {r.rating} <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                      </span>
                      <Link href={r.subject.link} target="_blank" className="font-medium text-white hover:text-blue-400">{r.subject.name}</Link>
                      {!r.visible && <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-600/40 text-slate-300">Hidden</span>}
                    </div>
                    {r.title && <p className="font-medium text-slate-100 break-words">{r.title}</p>}
                    {r.comment && <p className="text-slate-300 whitespace-pre-line break-words">{r.comment}</p>}
                    {!r.title && !r.comment && <p className="text-slate-500">No text, only stars.</p>}
                    {r.images.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {r.images.map((url, i) => (
                          <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`Open photo ${i + 1}`} className="relative h-16 w-16 rounded-lg overflow-hidden bg-slate-700">
                            <Image src={url} alt="" fill sizes="64px" className="object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                    {r.sellerReply && (
                      <p className="border-l-2 border-slate-600 pl-3 text-slate-400 whitespace-pre-line break-words">
                        <span className="font-medium text-slate-300">Seller: </span>{r.sellerReply}
                      </p>
                    )}
                    {r.reports.length > 0 && (
                      <ul className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 space-y-1 text-xs text-red-200">
                        {r.reports.map((report, i) => (
                          <li key={i} className="flex gap-2">
                            <Flag className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                            <span className="min-w-0 break-words">
                              <span className="font-semibold">{report.reason}</span>
                              {report.description && `: ${report.description}`} <span className="text-red-300/80">({report.by})</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-xs text-slate-500">
                      <Link href={`/admin/users/${r.customer.id}`} className="text-slate-400 hover:text-blue-400">{r.customer.name}</Link>
                      {r.seller && <>, about <Link href={`/admin/sellers/${r.seller.id}`} className="text-slate-400 hover:text-blue-400">{r.seller.name}</Link></>}
                      , {formatDateTime(r.createdAt)}
                    </p>
                  </div>
                  <div className="flex md:flex-col md:items-end gap-2 shrink-0">
                    {r.visible ? (
                      <button type="button" disabled={busy} onClick={() => setToHide(r)} className={`${button} bg-red-500/10 text-red-400 hover:bg-red-500/20`}>
                        <EyeOff className="h-3.5 w-3.5" /> Hide
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run(r.id, api.setAdminReviewVisible(kind, r.id, true), "The review is in the store again")}
                        className={`${button} bg-slate-700 text-slate-200 hover:bg-slate-600`}
                      >
                        <Eye className="h-3.5 w-3.5" /> Show again
                      </button>
                    )}
                    {r.reports.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run(r.id, api.dismissAdminReviewReports(r.id), "Reports dismissed")}
                        className={`${button} bg-slate-700 text-slate-200 hover:bg-slate-600`}
                      >
                        Dismiss reports
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {pagination && <AdminPagination page={page} pages={pages} total={pagination.total} onPageChange={setPage} />}
      </div>

      <ConfirmationModal
        isOpen={toHide !== null}
        title="Hide review"
        message={toHide
          ? `The review of "${toHide.subject.name}" by ${toHide.customer.name} leaves the store and no longer counts in the rating.${kind === "products" ? " The customer is told." : ""} You can show it again later.`
          : ""}
        confirmLabel="Hide review"
        onConfirm={() => {
          if (toHide) void run(toHide.id, api.setAdminReviewVisible(kind, toHide.id, false), "Review hidden");
          setToHide(null);
        }}
        onCancel={() => setToHide(null)}
        isDangerous
      />
    </div>
  );
}

export default function AdminReviewsPage() {
  return (
    <UrlFilters>
      {(params) => <Reviews initialStatus={STATUSES.find((s) => s.value === params.get("status"))?.value ?? "all"} />}
    </UrlFilters>
  );
}

"use client";

import { useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Activity, Boxes, Download, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { unwrap, useDebouncedValue, useResetPageOn } from "@/lib/admin-queries";
import { orderStatusLabel } from "@/lib/order-status-colors";
import { AdminPagination, FetchingBar, QueryErrorBanner, TableSkeleton, formatDateTime } from "@/components/admin/AdminUI";
import type { AuditLog, AuditLogPage, InventoryLog, SecurityLog } from "@/types/admin";

const TABS = [
  ["system", "Admin actions", Activity],
  ["logins", "Sign-in attempts", ShieldAlert],
  ["stock", "Stock changes", Boxes],
] as const;

const ENTITIES: [string, string][] = [
  ["seller_application", "Seller applications"],
  ["seller", "Sellers"],
  ["seller_document", "Seller documents"],
  ["user", "Users"],
  ["order", "Orders"],
  ["product", "Products"],
  ["category", "Categories"],
  ["coupon", "Coupons"],
  ["payout", "Payouts"],
  ["dispute", "Disputes"],
  ["flagged_product", "Reported products"],
  ["announcement", "Announcements"],
  ["platform_settings", "Platform settings"],
  ["super_admin", "Admin accounts"],
];

const STOCK_ACTIONS = ["SALE", "RESTOCK", "ADJUSTMENT", "RETURN"];

const LIMIT = 20;
/** Many failures from one address in a day; worth a look. */
const SUSPICIOUS_ATTEMPTS = 5;

const select = "px-3 py-2 border border-slate-700 rounded-lg text-sm bg-slate-900 text-white focus:outline-none focus:ring-2 focus:ring-blue-500";

/** One log list, a page at a time. */
function useLogs<T>(path: string, params: Record<string, string | number | undefined>) {
  return useQuery({
    queryKey: ["admin", "audit-logs", path, params],
    queryFn: () => unwrap(api.request<AuditLogPage<T>>("GET", `/admin/audit-logs${path}`, undefined, { params })),
    placeholderData: keepPreviousData,
  });
}

function LogTable<T extends { id: string }>({ query, columns, empty, row, filters, onPageChange }: {
  query: ReturnType<typeof useLogs<T>>;
  columns: string[];
  empty: string;
  row: (log: T) => ReactNode[];
  filters?: ReactNode;
  onPageChange: (page: number) => void;
}) {
  const pagination = query.data?.pagination;
  return (
    <>
      {query.isError && <QueryErrorBanner error={query.error} onRetry={() => query.refetch()} />}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        {filters}
        <button type="button" onClick={() => query.refetch()} className="ml-auto inline-flex items-center gap-2 px-3 py-2 bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg text-sm">
          <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>
      <div className="bg-slate-800 rounded-xl border border-slate-700/50 overflow-hidden">
        <FetchingBar active={query.isFetching && !query.isPending} />
        {query.isPending ? <TableSkeleton cols={columns.length} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-400 border-b border-slate-700/50">
                <tr>{columns.map((c) => <th key={c} className="px-5 py-3.5 font-medium whitespace-nowrap">{c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50 text-slate-300">
                {!query.data?.logs.length && (
                  <tr><td colSpan={columns.length} className="px-5 py-12 text-center text-slate-500">{empty}</td></tr>
                )}
                {query.data?.logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-700/30">
                    {row(log).map((cell, i) => <td key={columns[i]} className="px-5 py-3.5">{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pagination && <AdminPagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={onPageChange} />}
      </div>
    </>
  );
}

function SystemLogs() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const debouncedAction = useDebouncedValue(action.trim());
  useResetPageOn(`${entityType}|${debouncedAction}`, setPage);
  const query = useLogs<AuditLog>("", {
    page, limit: LIMIT, entityType: entityType || undefined, action: debouncedAction || undefined,
  });
  return (
    <LogTable
      query={query}
      onPageChange={setPage}
      columns={["Time", "Admin", "Action", "Record", "Details"]}
      empty="No admin actions match these filters."
      filters={
        <>
          <select aria-label="Type of record" value={entityType} onChange={(e) => setEntityType(e.target.value)} className={select}>
            <option value="">All records</option>
            {ENTITIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input type="search" aria-label="Search actions" placeholder="Action, e.g. approve payout" value={action}
              onChange={(e) => setAction(e.target.value)} className={`${select} pl-9 w-64 placeholder-slate-500`} />
          </div>
        </>
      }
      row={(log) => {
        const details = log.details ? JSON.stringify(log.details) : "";
        return [
          <span key="t" className="whitespace-nowrap text-slate-400">{formatDateTime(log.createdAt)}</span>,
          log.adminEmail,
          <span key="a" className="whitespace-nowrap text-blue-400 font-medium">{orderStatusLabel(log.action)}</span>,
          <div key="e">
            <p className="text-white">{orderStatusLabel(log.entityType)}</p>
            <p className="text-xs text-slate-500 font-mono">{log.entityId}</p>
          </div>,
          details ? <p key="d" title={details} className="max-w-sm truncate text-xs font-mono text-slate-400">{details}</p> : "—",
        ];
      }}
    />
  );
}

const LOGIN_COLORS: Record<string, string> = { Success: "text-green-400", Failed: "text-orange-400", Blocked: "text-red-400" };

function LoginLogs() {
  const [page, setPage] = useState(1);
  const query = useLogs<SecurityLog>("/security-logs", { page, limit: LIMIT });
  const logs = query.data?.logs ?? [];
  const exportPage = () =>
    downloadCsv(
      `sign_in_attempts_page_${page}_${new Date().toISOString().slice(0, 10)}.csv`,
      ["IP address", "Email", "Time", "Result", "Failures from this address (24h)"],
      logs.map((log) => [log.ip, log.email, log.timestamp, log.status, log.attempts]),
    );
  return (
    <LogTable
      query={query}
      onPageChange={setPage}
      columns={["Time", "Email", "IP address", "Result", "Failures (24h)"]}
      empty="No sign-in attempts recorded."
      filters={
        <button type="button" onClick={exportPage} disabled={logs.length === 0} className="inline-flex items-center gap-2 px-3 py-2 bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg text-sm disabled:opacity-50">
          <Download className="h-4 w-4" /> Export this page
        </button>
      }
      row={(log) => [
        <span key="t" className="whitespace-nowrap text-slate-400">{formatDateTime(log.timestamp)}</span>,
        log.email,
        <span key="i" className="font-mono text-xs">{log.ip}</span>,
        <span key="s" className={LOGIN_COLORS[log.status]}>{log.status}</span>,
        <span key="n" className={log.attempts >= SUSPICIOUS_ATTEMPTS ? "font-bold text-red-400" : ""}>{log.attempts}</span>,
      ]}
    />
  );
}

function StockLogs() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  useResetPageOn(action, setPage);
  const query = useLogs<InventoryLog>("/inventory", { page, limit: LIMIT, action: action || undefined });
  return (
    <LogTable
      query={query}
      onPageChange={setPage}
      columns={["Time", "Product", "Type", "Change", "Stock", "Notes"]}
      empty="No stock changes recorded."
      filters={
        <select aria-label="Type of change" value={action} onChange={(e) => setAction(e.target.value)} className={select}>
          <option value="">All changes</option>
          {STOCK_ACTIONS.map((a) => <option key={a} value={a}>{orderStatusLabel(a)}</option>)}
        </select>
      }
      row={(log) => [
        <span key="t" className="whitespace-nowrap text-slate-400">{formatDateTime(log.createdAt)}</span>,
        <span key="p" className="text-white">{log.productName ?? "Deleted product"}</span>,
        orderStatusLabel(log.action),
        <span key="c" className={log.quantityChange < 0 ? "text-red-400" : "text-green-400"}>
          {log.quantityChange > 0 ? "+" : ""}{log.quantityChange}
        </span>,
        <span key="s" className="whitespace-nowrap">{log.previousQuantity} → {log.newQuantity}</span>,
        log.notes || "—",
      ]}
    />
  );
}

export default function AdminAuditLogsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("system");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Security & Audit Logs</h1>
        <p className="text-sm text-slate-400 mt-1">What admins did, who tried to sign in, and how stock changed.</p>
      </div>
      <div role="tablist" className="flex border-b border-slate-700/50 overflow-x-auto">
        {TABS.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-2 whitespace-nowrap px-5 py-3 text-sm font-medium border-b-2 ${
              tab === id ? "border-blue-500 text-blue-400" : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      {tab === "system" ? <SystemLogs /> : tab === "logins" ? <LoginLogs /> : <StockLogs />}
    </div>
  );
}

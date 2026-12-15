"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CheckCheck,
  ChevronRight,
  CreditCard,
  FileText,
  Flag,
  Loader2,
  ShieldAlert,
  ShoppingCart,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { adminQueries, unwrap } from "@/lib/admin-queries";
import type { AdminAction, AdminNotification, AdminNotifications } from "@/types/admin";

const ICONS: Record<AdminNotification["type"], LucideIcon> = {
  order: ShoppingCart,
  application: FileText,
  payout: Wallet,
  dispute: ShieldAlert,
  report: Flag,
  payment: CreditCard,
};

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });

function timeAgo(date: string): string {
  const minutes = Math.round((Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 24 * 60) return relative.format(-Math.round(minutes / 60), "hour");
  return relative.format(-Math.round(minutes / (24 * 60)), "day");
}

export default function AdminNotificationCenter() {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<"activity" | "actions">("activity");
  const rootRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);

  const countQuery = useQuery(adminQueries.unreadCount());
  const listQuery = useQuery({ ...adminQueries.notifications(), enabled: isOpen, staleTime: 0 });
  const unread = countQuery.data?.count ?? 0;
  const list = listQuery.data;

  const toggle = () => {
    // The badge may be up to a minute old; bring it level with the list.
    if (!isOpen) void countQuery.refetch();
    setIsOpen(!isOpen);
  };

  // Close on an outside click or Escape.
  useEffect(() => {
    if (!isOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setIsOpen(false);
      bellRef.current?.focus();
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  // Shown as read at once; the refresh afterwards brings back the server's answer.
  const markRead = useMutation({
    mutationFn: (target: AdminNotification | { all: string }) =>
      unwrap<unknown>(
        "all" in target ? api.markAllAdminNotificationsRead(target.all) : api.markAdminNotificationRead(target.key)
      ),
    onMutate: async (target) => {
      const { queryKey } = adminQueries.notifications();
      const countKey = adminQueries.unreadCount().queryKey;
      await Promise.all([queryClient.cancelQueries({ queryKey }), queryClient.cancelQueries({ queryKey: countKey })]);
      const all = "all" in target;
      queryClient.setQueryData<AdminNotifications>(queryKey, (old) =>
        old && { ...old, activity: old.activity.map((n) => (all || n.key === target.key ? { ...n, read: true } : n)) }
      );
      queryClient.setQueryData<{ count: number }>(countKey, (old) => old && { count: all ? 0 : Math.max(0, old.count - 1) });
    },
    onError: () => toast.error("Couldn't mark as read. Please try again."),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: adminQueries.notifications().queryKey });
      void queryClient.invalidateQueries({ queryKey: adminQueries.unreadCount().queryKey });
    },
  });

  const openItem = (item: AdminNotification) => {
    setIsOpen(false);
    if (!item.read) markRead.mutate(item);
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={bellRef}
        type="button"
        onClick={toggle}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title="Notifications"
        className={`relative p-2 rounded-lg transition-colors ${
          isOpen ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white hover:bg-slate-700/50"
        }`}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-red-500 text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-4 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px] flex flex-col max-h-[min(600px,calc(100dvh-5rem))] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl shadow-black/50 z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 pl-4 pr-2 pt-3 pb-2">
            <h3 className="text-sm font-semibold text-white">Notifications</h3>
            <div className="flex items-center gap-1">
              {list && unread > 0 && (
                <button
                  type="button"
                  onClick={() => markRead.mutate({ all: list.asOf })}
                  disabled={markRead.isPending}
                  className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all as read
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close notifications"
                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex gap-1 px-3 border-b border-slate-700/70">
            <Tab active={tab === "activity"} onClick={() => setTab("activity")} label="Activity" count={unread} />
            <Tab active={tab === "actions"} onClick={() => setTab("actions")} label="Needs action" count={list?.actions.length ?? 0} />
          </div>

          <div className="overflow-y-auto overscroll-contain flex-1 min-h-0">
            {listQuery.isError && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-red-300 bg-red-500/10">
                <span>Couldn&apos;t load notifications.</span>
                <button type="button" onClick={() => listQuery.refetch()} className="font-medium underline underline-offset-2">
                  Try again
                </button>
              </div>
            )}
            {listQuery.isPending ? (
              <div className="flex justify-center py-14" role="status" aria-label="Loading notifications">
                <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
              </div>
            ) : !list ? null : tab === "activity" ? (
              list.activity.length > 0 ? (
                <ul className="divide-y divide-slate-800">
                  {list.activity.map((item) => (
                    <ActivityRow key={item.key} item={item} onOpen={() => openItem(item)} />
                  ))}
                </ul>
              ) : (
                <Empty title="No notifications yet" text="New orders, applications, payouts and disputes will show up here." />
              )
            ) : list.actions.length > 0 ? (
              <ul className="divide-y divide-slate-800">
                {list.actions.map((action) => (
                  <ActionRow key={action.id} action={action} onOpen={() => setIsOpen(false)} />
                ))}
              </ul>
            ) : (
              <Empty title="All clear" text="Nothing is waiting for you right now." />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Tab({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex items-center gap-2 px-3 py-2.5 -mb-px text-sm font-medium border-b-2 transition-colors ${
        active ? "border-blue-500 text-white" : "border-transparent text-slate-400 hover:text-slate-200"
      }`}
    >
      {label}
      {count > 0 && (
        <span className="min-w-[20px] px-1.5 py-0.5 rounded-full bg-slate-700 text-[11px] leading-none text-slate-200 text-center">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}

function ActivityRow({ item, onOpen }: { item: AdminNotification; onOpen: () => void }) {
  const Icon = ICONS[item.type];
  return (
    <li>
      <Link
        href={item.link}
        onClick={onOpen}
        className={`flex items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-800 ${item.read ? "" : "bg-blue-500/[0.07]"}`}
      >
        <span
          className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${
            item.urgent ? "bg-red-500/15 text-red-400" : "bg-slate-700/70 text-slate-300"
          }`}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-sm ${item.read ? "text-slate-300" : "font-semibold text-white"}`}>{item.title}</span>
          <span className="block text-xs text-slate-400 mt-0.5 break-words line-clamp-2">{item.message}</span>
          <span className="block text-[11px] text-slate-500 mt-1">
            <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString("en-GB")}>
              {timeAgo(item.createdAt)}
            </time>
          </span>
        </span>
        {!item.read && (
          <span className="mt-2 h-2 w-2 flex-shrink-0 rounded-full bg-blue-500">
            <span className="sr-only">Unread</span>
          </span>
        )}
      </Link>
    </li>
  );
}

function ActionRow({ action, onOpen }: { action: AdminAction; onOpen: () => void }) {
  return (
    <li>
      <Link
        href={action.link}
        onClick={onOpen}
        className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-800"
      >
        <span
          className={`flex h-8 min-w-8 px-1.5 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold ${
            action.severity === "critical" ? "bg-red-500/15 text-red-400" : "bg-amber-500/15 text-amber-400"
          }`}
        >
          {action.count > 999 ? "999+" : action.count}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-white">{action.title}</span>
          <span className="block text-xs text-slate-400 mt-0.5">{action.message}</span>
        </span>
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-slate-600 group-hover:text-slate-400" />
      </Link>
    </li>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="px-6 py-14 text-center">
      <Bell className="h-8 w-8 text-slate-600 mx-auto mb-3" />
      <p className="text-sm font-medium text-slate-300">{title}</p>
      <p className="text-xs text-slate-500 mt-1">{text}</p>
    </div>
  );
}

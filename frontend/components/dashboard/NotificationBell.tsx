"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import type { AppNotification } from "@/lib/api/shopper";
import { cn } from "@/lib/utils";

/** Links come from our own server, but only follow ones that stay on this site. */
const safeLink = (url: string | null) => (url && /^\/(?![/\\])/.test(url) ? url : null);

/** Marks a notification as read and opens the page it is about. */
export function useOpenNotification() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return async (n: AppNotification) => {
    const link = safeLink(n.linkUrl);
    if (link) router.push(link);
    if (!n.read) {
      await api.markNotificationRead(n.id);
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  };
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return async () => {
    const res = await api.markAllNotificationsRead();
    if (!res.success) toast.error(res.message || "Couldn't update your notifications");
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };
}

export function NotificationRow({ notification: n, onOpen }: { notification: AppNotification; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "w-full text-left px-4 py-3 border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors flex gap-3",
        !n.read && "bg-blue-50/50",
      )}
    >
      <span className={cn("mt-1.5 h-2 w-2 rounded-full shrink-0", n.read ? "bg-transparent" : "bg-blue-600")}>
        {!n.read && <span className="sr-only">Unread</span>}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-900">{n.title}</span>
        <span className="block text-sm text-slate-600 line-clamp-3 break-words">{n.message}</span>
        <span className="block text-xs text-slate-400 mt-1">
          {new Date(n.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
        </span>
      </span>
    </button>
  );
}

export function NotificationBell({ allHref = "/account/notifications" }: { allHref?: string }) {
  const { isAuthenticated } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const open = useOpenNotification();
  const markAllRead = useMarkAllRead();

  const { data } = useQuery({
    queryKey: ["notifications", "bell"],
    queryFn: async () => {
      const res = await api.getNotifications({ limit: 10 });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    enabled: isAuthenticated,
    refetchInterval: 60_000,
  });
  const notifications = data?.notifications ?? [];
  const unread = data?.unreadCount ?? 0;

  useEffect(() => {
    if (!isOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setIsOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  if (!isAuthenticated) return null;

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative p-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
      >
        <Bell className="w-6 h-6" />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 h-4 min-w-4 px-0.5 flex items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="fixed left-4 right-4 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 shadow-xl border border-slate-200 bg-white rounded-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
            <h3 className="font-semibold text-slate-900">Notifications</h3>
            {unread > 0 && (
              <button type="button" onClick={markAllRead} className="text-xs font-medium text-blue-600 hover:text-blue-700">
                Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-[350px] overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">You have no notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <NotificationRow
                  key={n.id}
                  notification={n}
                  onOpen={() => {
                    setIsOpen(false);
                    void open(n);
                  }}
                />
              ))
            )}
          </div>
          <Link
            href={allHref}
            onClick={() => setIsOpen(false)}
            className="block text-center py-2.5 text-sm font-medium text-blue-600 hover:bg-slate-50 border-t border-slate-100"
          >
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}

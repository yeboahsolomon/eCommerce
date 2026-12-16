"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bell, Loader2 } from "lucide-react";
import { NotificationRow, useMarkAllRead, useOpenNotification } from "@/components/dashboard/NotificationBell";
import Pagination from "@/components/listing/Pagination";
import AccountPage from "@/components/shared/AccountPage";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";

export default function NotificationsPage() {
  const { isAuthenticated } = useAuth();
  const [page, setPage] = useState(1);
  const open = useOpenNotification();
  const markAllRead = useMarkAllRead();

  const { data, isError } = useQuery({
    queryKey: ["notifications", "page", page],
    queryFn: async () => {
      const res = await api.getNotifications({ page, limit: 20 });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    enabled: isAuthenticated,
    placeholderData: keepPreviousData,
  });

  return (
    <AccountPage
      title="Notifications"
      actions={!!data?.unreadCount && (
        <button type="button" onClick={markAllRead} className="text-sm font-medium text-blue-600 hover:underline">
          Mark all as read
        </button>
      )}
    >
      {isError ? (
        <p className="text-slate-500">We couldn&apos;t load your notifications. Please try again.</p>
      ) : !data ? (
        <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : data.notifications.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
          <Bell className="h-12 w-12 text-slate-300 mx-auto mb-4" />
          <h2 className="text-lg font-medium text-slate-900 mb-1">No notifications yet</h2>
          <p className="text-slate-500">Delivery updates, refunds and stock alerts will show up here.</p>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            {data.notifications.map((n) => <NotificationRow key={n.id} notification={n} onOpen={() => open(n)} />)}
          </div>
          <Pagination page={page} totalPages={data.pagination.pages ?? 1} onChange={setPage} />
        </>
      )}
    </AccountPage>
  );
}

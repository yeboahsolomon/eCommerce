"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { NotificationRow, useMarkAllRead, useOpenNotification } from "@/components/dashboard/NotificationBell";
import { unwrap } from "@/components/seller/queries";
import SellerList from "@/components/seller/SellerList";
import { PageHeader, buttonSecondary, panelClass } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function SellerNotificationsPage() {
  const filters = useUrlFilters();
  const { page } = filters;
  const open = useOpenNotification();
  const markAllRead = useMarkAllRead();
  const query = useQuery({
    queryKey: ["notifications", "page", page],
    queryFn: () => unwrap(api.getNotifications({ page, limit: 20 })),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifications"
        actions={!!query.data?.unreadCount && <button type="button" onClick={markAllRead} className={buttonSecondary}>Mark all as read</button>}
      />
      <SellerList
        what="your notifications"
        query={query}
        items={query.data?.notifications}
        empty={{ icon: Bell, title: "No notifications yet", text: "New reviews, questions and return requests will show up here." }}
        page={page}
        totalPages={query.data?.pagination.pages}
        onPage={(next) => filters.set({ page: next })}
      >
        {(notifications) => (
          <div className={cn(panelClass, "overflow-hidden")}>
            {notifications.map((n) => <NotificationRow key={n.id} notification={n} onOpen={() => open(n)} />)}
          </div>
        )}
      </SellerList>
    </div>
  );
}

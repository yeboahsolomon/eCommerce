"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ShoppingBag } from "lucide-react";
import { ORDER_STATUS } from "@/components/seller/OrderStatus";
import { unwrap, useTasks } from "@/components/seller/queries";
import SearchBox from "@/components/seller/SearchBox";
import SellerList from "@/components/seller/SellerList";
import { FilterTabs, PageHeader } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { api } from "@/lib/api";
import type { SellerOrderSummary } from "@/types/seller";
import OrderCard from "./OrderCard";

const FILTERS = ["ALL", ...(Object.keys(ORDER_STATUS) as SellerOrderSummary["status"][])] as const;

export default function SellerOrdersPage() {
  const filters = useUrlFilters();
  const { page, search } = filters;
  const status = filters.oneOf("status", FILTERS);

  const tasks = useTasks().data;
  const waiting: Partial<Record<(typeof FILTERS)[number], number>> = { PENDING: tasks?.newOrders, PROCESSING: tasks?.toShip };

  const query = useQuery({
    queryKey: ["seller-orders", status, search, page],
    queryFn: () => unwrap(api.getSellerOrders({ page, search: search || undefined, status: status === "ALL" ? undefined : status })),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-5">
      <PageHeader title="Orders" description="Accept new orders, send them, and tell the customer where they are." />
      <SearchBox value={search} onSearch={(text) => filters.set({ search: text })} placeholder="Order number, customer or phone" />
      <FilterTabs
        label="Orders to show"
        options={FILTERS.map((value) => ({ value, label: value === "ALL" ? "All" : ORDER_STATUS[value].label, count: waiting[value] }))}
        value={status}
        onChange={(value) => filters.set({ status: value === "ALL" ? undefined : value })}
      />
      <SellerList
        what="your orders"
        query={query}
        items={query.data?.orders}
        empty={
          search || status !== "ALL"
            ? { icon: ShoppingBag, title: "No orders match", text: "Try another search or filter." }
            : { icon: ShoppingBag, title: "No orders yet", text: "When a customer buys from you, the order shows up here and we email you." }
        }
        page={page}
        totalPages={query.data?.pagination.pages}
        onPage={(next) => filters.set({ page: next })}
      >
        {(orders) => (
          <ul className="space-y-3">
            {orders.map((order) => <OrderCard key={order.id} order={order} startOpen={orders.length === 1 && !!search} />)}
          </ul>
        )}
      </SellerList>
    </div>
  );
}

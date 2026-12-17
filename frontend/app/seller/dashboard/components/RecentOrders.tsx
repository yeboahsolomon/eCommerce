"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { DASHBOARD } from "@/components/seller/nav";
import OrderStatus from "@/components/seller/OrderStatus";
import { unwrap } from "@/components/seller/queries";
import { panelClass } from "@/components/seller/ui";
import { api } from "@/lib/api";
import { formatPesewas } from "@/lib/money";

export default function RecentOrders() {
  const { data, isError } = useQuery({
    queryKey: ["seller-orders", "recent"],
    queryFn: () => unwrap(api.getSellerOrders({ limit: 5 })),
  });

  return (
    <section aria-labelledby="recent-title" className={panelClass}>
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <h2 id="recent-title" className="font-semibold text-slate-900">Latest orders</h2>
        <Link href={`${DASHBOARD}/orders`} className="-my-2 py-2 text-sm font-medium text-blue-700 hover:underline">All orders</Link>
      </div>
      {!data?.orders.length ? (
        <p className="px-5 pb-8 pt-2 text-sm text-slate-600">
          {isError ? "We couldn't load your orders. Refresh the page to try again." : data ? "No orders yet." : "Loading"}
        </p>
      ) : (
        <ul className="pb-2">
          {data.orders.map((order) => (
            <li key={order.id}>
              <Link href={`${DASHBOARD}/orders?search=${encodeURIComponent(order.orderNumber)}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{order.address?.fullName ?? "Customer"}</span>
                  <span className="block truncate text-sm text-slate-600">{order.orderNumber}</span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-sm font-semibold tabular-nums text-slate-900">{formatPesewas(order.totalAmount)}</span>
                  <OrderStatus order={order} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

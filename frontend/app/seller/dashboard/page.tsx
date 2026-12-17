"use client";

import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PackagePlus } from "lucide-react";
import { DASHBOARD } from "@/components/seller/nav";
import { unwrap } from "@/components/seller/queries";
import SetupList from "@/components/seller/SetupList";
import { LoadError, ListLoading, PageHeader, buttonPrimary } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import BestSellers from "./components/BestSellers";
import RecentOrders from "./components/RecentOrders";
import SalesPanel, { PERIODS } from "./components/SalesPanel";
import TaskList from "./components/TaskList";

export default function SellerOverviewPage() {
  const { user } = useAuth();
  const filters = useUrlFilters();
  const period = filters.oneOf("days", PERIODS);

  const { data, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ["seller-overview", period],
    queryFn: () => unwrap(api.getSellerOverview(Number(period))),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={user?.firstName ? `Hello, ${user.firstName}` : "Hello"}
        actions={
          <Link href={`${DASHBOARD}/products/new`} className={buttonPrimary}>
            <PackagePlus className="h-4 w-4" /> Add a product
          </Link>
        }
      />
      {/* One column, most urgent first; on a wide screen the short lists stand beside the sales. */}
      <div className="flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_21rem] xl:items-start">
        <div className="contents xl:order-2 xl:flex xl:flex-col xl:gap-6">
          <div className="order-1 empty:hidden"><TaskList /></div>
          {data && <div className="order-5 empty:hidden"><SetupList productCount={data.activeProducts} /></div>}
          {data && <div className="order-4"><BestSellers items={data.bestSellers} days={data.days} /></div>}
        </div>
        <div className="contents xl:block xl:min-w-0 xl:space-y-6">
          <div className="order-2">
            {data
              ? <SalesPanel data={data} period={period} onPeriod={(days) => filters.set({ days })} refreshing={isPlaceholderData} />
              : isError ? <LoadError what="your sales figures" onRetry={refetch} /> : <ListLoading />}
          </div>
          <div className="order-3"><RecentOrders /></div>
        </div>
      </div>
    </div>
  );
}

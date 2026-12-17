"use client";

import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PackagePlus } from "lucide-react";
import { DASHBOARD } from "@/components/seller/nav";
import { unwrap } from "@/components/seller/queries";
import SetupList from "@/components/seller/SetupList";
import { LoadError, Loading, PageHeader, buttonPrimary } from "@/components/seller/ui";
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
      <TaskList />
      {isError && !data ? (
        <LoadError what="your sales figures" onRetry={refetch} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <SetupList productCount={data.activeProducts} />
          <SalesPanel data={data} period={period} onPeriod={(days) => filters.set({ days })} refreshing={isPlaceholderData} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <RecentOrders />
            <BestSellers items={data.bestSellers} days={data.days} />
          </div>
        </>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import { HydrationBoundary, QueryClient, dehydrate } from "@tanstack/react-query";
import FlashSalesClient from "./FlashSalesClient";
import { serverGet } from "@/lib/server-api";
import { SITE } from "@/lib/site";
import type { FlashSalesPageData } from "@/types";

export const metadata: Metadata = {
  title: `Flash sales: today's best deals | ${SITE.name}`,
  description: `Today's biggest discounts on ${SITE.name}, while stock lasts.`,
  alternates: { canonical: "/flash-sales" },
};

/** The first page of deals comes with the page */
export default async function FlashSalesPage() {
  const queryClient = new QueryClient();
  // Same request as FlashSalesClient's first one (page 1, 20 a page)
  const res = await serverGet<FlashSalesPageData>("/products/flash-sales?page=1&limit=20", 60);
  if (res.success && res.data) queryClient.setQueryData(["flash-sales", 1], res.data);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <FlashSalesClient />
    </HydrationBoundary>
  );
}

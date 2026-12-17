import { Suspense } from "react";
import type { Metadata } from "next";
import Breadcrumbs from "@/components/shared/Breadcrumbs";
import StoreDirectory from "@/components/store/StoreDirectory";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Stores | ${SITE.name}`,
  description: `Find the stores that sell on ${SITE.name}, by name or region.`,
  alternates: { canonical: "/stores" },
};

export default function StoresPage() {
  return (
    <div className="space-y-6 pb-6">
      <Breadcrumbs items={[{ label: "Stores" }]} />
      <Suspense fallback={null}>
        <StoreDirectory />
      </Suspense>
    </div>
  );
}

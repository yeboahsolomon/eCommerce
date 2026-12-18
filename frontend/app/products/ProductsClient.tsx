"use client";

import { Suspense, useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Loader2, Package } from "lucide-react";
import { api } from "@/lib/api";
import type { Product } from "@/types";
import ProductGrid from "@/components/listing/ProductGrid";
import ProductCardSkeleton from "@/components/ui/ProductCardSkeleton";
import Breadcrumbs from "@/components/shared/Breadcrumbs";
import Pagination from "@/components/listing/Pagination";
import {
  ActiveFilterChips,
  FilterDrawer,
  FilterDrawerButton,
  FilterSidebar,
  SortSelect,
} from "@/components/listing/ProductFilters";
import { type ListingFilters, readFilters, toApiParams, withFilters, countActiveFilters } from "@/lib/listing-filters";

const PAGE_SIZE = 24;

type ProductsPageData = NonNullable<Awaited<ReturnType<typeof api.getProducts>>["data"]>;

function ProductsPageContent({ initialData }: { initialData?: ProductsPageData | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => readFilters(new URLSearchParams(searchParams.toString())), [searchParams]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const update = useCallback(
    (changes: Partial<ListingFilters>) => {
      router.push(`${pathname}${withFilters(new URLSearchParams(searchParams.toString()), changes)}`, { scroll: false });
    },
    [router, pathname, searchParams],
  );
  const clearAll = useCallback(() => router.push(pathname, { scroll: false }), [router, pathname]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["products-listing", searchParams.toString()],
    queryFn: async () => {
      const res = await api.getProducts({ ...toApiParams(filters), limit: PAGE_SIZE });
      if (!res.success || !res.data) throw new Error(res.message || "Failed to load products");
      return res.data;
    },
    placeholderData: keepPreviousData,
    // The plain first page comes from the server (page.tsx)
    initialData: searchParams.toString() === "" ? initialData ?? undefined : undefined,
  });

  const { data: facets } = useQuery({
    queryKey: ["product-facets", "all"],
    queryFn: async () => {
      const res = await api.getProductFacets();
      return res.success ? res.data : undefined;
    },
    staleTime: 5 * 60 * 1000,
  });

  const products = (data?.products ?? []) as Product[];
  const pagination = data?.pagination as { total: number; totalPages?: number; pages?: number } | undefined;
  const total = pagination?.total ?? 0;
  const totalPages = pagination?.totalPages ?? pagination?.pages ?? 1;
  const hasFilters = countActiveFilters(filters) > 0;

  const goToPage = (page: number) => {
    update({ page });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="bg-slate-50 min-h-screen pb-24 md:pb-12">
      <div className="max-w-store mx-auto px-4 py-4">
        <Breadcrumbs />
      </div>

      <div className="max-w-store mx-auto px-4">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">All Products</h1>
            <p className="text-slate-500 text-sm mt-1">
              {isLoading ? "Loading…" : `${total.toLocaleString()} ${total === 1 ? "product" : "products"}`}
            </p>
          </div>
        </div>

        <div className="flex gap-8 items-start">
          <FilterSidebar filters={filters} facets={facets} onChange={update} onClear={clearAll} />

          <div className="flex-1 min-w-0">
            {/* Toolbar */}
            <div className="flex items-center justify-between gap-3 bg-white rounded-xl border border-slate-100 px-4 py-3 shadow-sm mb-4">
              <div className="flex items-center gap-3">
                <FilterDrawerButton filters={filters} onClick={() => setDrawerOpen(true)} />
                <span className="hidden sm:flex items-center gap-2 text-sm text-slate-500">
                  <Package className="h-4 w-4" />
                  {total > 0
                    ? `Showing ${(filters.page - 1) * PAGE_SIZE + 1}–${Math.min(filters.page * PAGE_SIZE, total)} of ${total}`
                    : "No results"}
                  {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-blue-600" />}
                </span>
              </div>
              <SortSelect value={filters.sort} onChange={(sort) => update({ sort })} />
            </div>

            {hasFilters && (
              <div className="mb-4">
                <ActiveFilterChips filters={filters} facets={facets} onChange={update} onClear={clearAll} />
              </div>
            )}

            {isLoading ? (
              <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <ProductCardSkeleton key={i} />
                ))}
              </div>
            ) : products.length > 0 ? (
              <ProductGrid products={products} />
            ) : (
              <div className="text-center py-20 bg-white rounded-2xl shadow-sm border border-slate-100">
                <h2 className="text-xl font-bold text-slate-900 mb-2">No products found</h2>
                <p className="text-slate-500 mb-6">
                  {hasFilters ? "No products match these filters." : "There are no products listed yet."}
                </p>
                {hasFilters && (
                  <button
                    onClick={clearAll}
                    className="inline-flex items-center gap-2 bg-slate-900 text-white px-6 py-3 rounded-xl font-semibold hover:bg-slate-800"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            )}

            <Pagination page={filters.page} totalPages={totalPages} onChange={goToPage} />
          </div>
        </div>
      </div>

      <FilterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        filters={filters}
        facets={facets}
        onChange={update}
        onClear={clearAll}
        resultCount={isLoading ? undefined : total}
      />
    </div>
  );
}

export default function ProductsClient({ initialData }: { initialData?: ProductsPageData | null }) {
  return (
    <Suspense
      fallback={
        <div className="bg-slate-50 min-h-screen flex justify-center items-center">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        </div>
      }
    >
      <ProductsPageContent initialData={initialData} />
    </Suspense>
  );
}

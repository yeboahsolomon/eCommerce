"use client";

import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Loader2, Package } from "lucide-react";
import Pagination from "@/components/listing/Pagination";
import { ActiveFilterChips, FilterDrawer, FilterDrawerButton, FilterSidebar, SortSelect } from "@/components/listing/ProductFilters";
import SearchBox from "@/components/seller/SearchBox";
import ProductCard from "@/components/ui/ProductCard";
import ProductCardSkeleton from "@/components/ui/ProductCardSkeleton";
import { api } from "@/lib/api";
import { countActiveFilters, readFilters, toApiParams, withFilters, type ListingFilters } from "@/lib/listing-filters";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 24;
const gridClass = "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))] sm:gap-5";

/** Everything the store sells. Search, category, filters and page live in the address. */
type StorePageProducts = NonNullable<Awaited<ReturnType<typeof api.getProducts>>["data"]>;

/** initialData: the store's plain first page, built on the server (shop/[slug]/page.tsx) */
export default function StoreProducts({ slug, name, isPaused, initialData }: { slug: string; name: string; isPaused: boolean; initialData?: StorePageProducts | null }) {
  const searchParams = useSearchParams();
  const section = useRef<HTMLElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // One store: "ships from" and "seller" have nothing to choose
  const filters = useMemo<ListingFilters>(() => ({ ...readFilters(new URLSearchParams(searchParams)), regions: [], seller: undefined }), [searchParams]);
  const search = searchParams.get("q")?.trim() ?? "";
  const category = searchParams.get("category") ?? "";

  // history instead of the router: the store itself doesn't have to load again
  const go = (query: string, how: "pushState" | "replaceState" = "pushState") =>
    window.history[how](null, "", `${window.location.pathname}${query}`);
  const update = (changes: Partial<ListingFilters>) => go(withFilters(new URLSearchParams(window.location.search), changes));
  const setParam = (key: "q" | "category", value: string, how?: "replaceState") => {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete("page");
    go(params.size ? `?${params}` : "", how);
  };
  const clearAll = () => go("");
  const goToPage = (page: number) => {
    update({ page });
    section.current?.scrollIntoView({ behavior: "smooth" });
  };

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ["store-products", slug, search, category, filters],
    queryFn: async () => {
      const res = await api.getProducts({ ...toApiParams(filters), seller: slug, limit: PAGE_SIZE, search: search || undefined, category: category || undefined });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    placeholderData: keepPreviousData,
    initialData: searchParams.toString() === "" ? initialData ?? undefined : undefined,
  });
  const { data: facets } = useQuery({
    queryKey: ["product-facets", "store", slug],
    queryFn: async () => {
      const res = await api.getProductFacets({ seller: slug });
      return res.success && res.data ? { ...res.data, regions: [], sellers: [] } : null;
    },
    staleTime: 5 * 60 * 1000,
  });

  const products = data?.products ?? [];
  const total = data?.pagination.total ?? 0;
  const totalPages = data?.pagination.totalPages ?? 1;
  const categories = facets?.categories ?? [];
  const isFiltered = countActiveFilters(filters) > 0 || !!search || !!category;
  const panel = { filters, facets: facets ?? undefined, onChange: update, onClear: clearAll };

  return (
    <section ref={section} aria-labelledby="products-title" className="scroll-mt-32">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 id="products-title" className="text-lg font-bold text-slate-900">Products</h2>
          <p role="status" className="text-sm text-slate-600">
            {data && `${total.toLocaleString("en-US")} ${isFiltered ? "found" : "in total"}`}
            {isFetching && !isLoading && <Loader2 className="ml-2 inline h-4 w-4 animate-spin text-blue-600" aria-label="Loading" />}
          </p>
        </div>
        <SearchBox value={search} onSearch={(text) => setParam("q", text, "replaceState")} placeholder={`Search ${name}`} />
      </div>

      {categories.length > 1 && (
        <div role="group" aria-label="Category" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:flex-wrap sm:px-0">
          {[{ slug: "", name: "All" }, ...categories].map((c) => (
            <button
              key={c.slug}
              type="button"
              aria-pressed={category === c.slug}
              onClick={() => setParam("category", c.slug)}
              className={cn(
                "h-10 shrink-0 rounded-full border px-4 text-sm font-medium",
                category === c.slug ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-start gap-8">
        <FilterSidebar {...panel} />
        <div className="min-w-0 flex-1">
          <div className="mb-4 flex items-center justify-between gap-3 lg:justify-end">
            <FilterDrawerButton filters={filters} onClick={() => setDrawerOpen(true)} />
            <SortSelect value={filters.sort} onChange={(sort) => update({ sort })} />
          </div>
          {countActiveFilters(filters) > 0 && <div className="mb-4"><ActiveFilterChips {...panel} /></div>}

          {isLoading ? (
            <div className={gridClass}>{Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}</div>
          ) : isError ? (
            <Message title="The products couldn't be loaded" action="Try again" onAction={() => void refetch()}>Check your connection and try again.</Message>
          ) : products.length > 0 ? (
            <div className={cn(gridClass, "transition-opacity", isFetching && "opacity-70")}>
              {products.map((product, i) => <ProductCard key={product.id} product={product} eager={i < 4} hideSeller />)}
            </div>
          ) : isPaused ? (
            <Message title="Nothing for sale right now">The products come back when the store reopens.</Message>
          ) : isFiltered || filters.page > 1 ? (
            <Message title="No products match" action="Show everything" onAction={clearAll}>
              {search ? `Nothing here matches “${search}”.` : "Try fewer filters."}
            </Message>
          ) : (
            <Message title="No products yet">Follow the store to hear when it adds some.</Message>
          )}

          <Pagination page={filters.page} totalPages={totalPages} onChange={goToPage} />
        </div>
      </div>

      <FilterDrawer {...panel} open={drawerOpen} onClose={() => setDrawerOpen(false)} resultCount={isLoading ? undefined : total} />
    </section>
  );
}

function Message({ title, children, action, onAction }: { title: string; children: React.ReactNode; action?: string; onAction?: () => void }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-16 text-center">
      <Package className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
      <h3 className="mt-3 text-lg font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 break-words text-sm text-slate-600">{children}</p>
      {action && (
        <button type="button" onClick={onAction} className="mt-5 h-11 rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white hover:bg-slate-800">
          {action}
        </button>
      )}
    </div>
  );
}

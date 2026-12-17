"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Loader2, Search as SearchIcon } from "lucide-react";
import Pagination from "@/components/listing/Pagination";
import SortMenu from "@/components/listing/SortMenu";
import { ActiveFilterChips, FilterDrawer, FilterDrawerButton, FilterSidebar } from "@/components/listing/ProductFilters";
import Breadcrumbs from "@/components/shared/Breadcrumbs";
import ProductCard from "@/components/ui/ProductCard";
import ProductCardSkeleton from "@/components/ui/ProductCardSkeleton";
import { api } from "@/lib/api";
import { countActiveFilters, readFilters, withFilters, type ListingFilters } from "@/lib/listing-filters";
import { cn } from "@/lib/utils";
import type { SearchSort } from "@/types";

const PAGE_SIZE = 24;
const SORTS: { value: SearchSort; label: string }[] = [
  { value: "relevance", label: "Best match" },
  { value: "best_selling", label: "Best selling" },
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "rating", label: "Top rated" },
];
const gridClass = "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))] sm:gap-5";
const pill = (active: boolean) =>
  cn("h-10 shrink-0 rounded-full border px-4 text-sm font-medium", active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50");

/** Results for ?q=. Category, filters, order and page live in the address, so a search can be shared. */
export default function SearchResults() {
  const searchParams = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const q = searchParams.get("q")?.trim() ?? "";
  const category = searchParams.get("category") ?? "";
  const sortParam = searchParams.get("sort");
  const sort = SORTS.some((s) => s.value === sortParam) ? (sortParam as SearchSort) : "relevance";
  // Region and seller don't apply here
  const filters = useMemo<ListingFilters>(() => ({ ...readFilters(new URLSearchParams(searchParams)), regions: [], seller: undefined, sort: undefined }), [searchParams]);

  // history instead of the router: nothing else on the page has to load again
  const go = (query: string) => window.history.pushState(null, "", `${window.location.pathname}${query}`);
  const update = (changes: Partial<ListingFilters>) => go(withFilters(new URLSearchParams(window.location.search), changes));
  const setParam = (key: "category" | "sort", value: string) => {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete("page");
    go(`?${params}`);
  };
  const clearAll = () => go(`?q=${encodeURIComponent(q)}`);
  const goToPage = (page: number) => {
    update({ page });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ["search-results", q, category, sort, filters],
    queryFn: async () => {
      const res = await api.search(q, {
        page: filters.page,
        limit: PAGE_SIZE,
        sort,
        category: category || undefined,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        minRating: filters.minRating,
        inStock: filters.inStock || undefined,
        onSale: filters.onSale || undefined,
      });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    enabled: !!q,
    placeholderData: keepPreviousData,
  });
  const { data: popular = [] } = useQuery({
    queryKey: ["search-popular"],
    queryFn: async () => (await api.getPopularSearches()).data?.popular ?? [],
    staleTime: 5 * 60 * 1000,
    enabled: !q || data?.pagination.total === 0,
  });

  const products = data?.products ?? [];
  const total = data?.pagination.total ?? 0;
  const categories = data?.categories ?? [];
  const filtered = countActiveFilters(filters) > 0 || !!category;
  const panel = { filters, onChange: update, onClear: clearAll };

  const popularList = popular.length > 0 && (
    <div className="mt-8">
      <h2 className="text-sm font-semibold text-slate-700">Popular right now</h2>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {popular.map((item) => (
          <a key={item.slug} href={`/search?q=${encodeURIComponent(item.text)}`} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:border-blue-300 hover:text-blue-700">
            {item.text}
          </a>
        ))}
      </div>
    </div>
  );

  if (!q) {
    return (
      <div className="px-4 py-16 text-center">
        <SearchIcon className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-bold text-slate-900">What are you looking for?</h1>
        <p className="mt-2 text-slate-600">Type in the search box at the top: a product, a brand, a category or a store.</p>
        {popularList}
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-6">
      <Breadcrumbs items={[{ label: "Search" }, { label: `“${q}”` }]} />

      <div>
        <h1 className="break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Results for “{q}”</h1>
        <p role="status" className="mt-1 text-sm text-slate-600">
          {data && `${total.toLocaleString("en-US")} ${total === 1 ? "product" : "products"}`}
          {isFetching && !isLoading && <Loader2 className="ml-2 inline h-4 w-4 animate-spin text-blue-600" aria-label="Loading" />}
        </p>
      </div>

      {categories.length > 1 && (
        <div role="group" aria-label="Category" className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" aria-pressed={!category} onClick={() => setParam("category", "")} className={pill(!category)}>All</button>
          {categories.map((c) => (
            <button key={c.slug} type="button" aria-pressed={category === c.slug} onClick={() => setParam("category", c.slug)} className={pill(category === c.slug)}>
              {c.name} <span className={category === c.slug ? "text-slate-300" : "text-slate-500"}>{c.count}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex items-start gap-8">
        <FilterSidebar {...panel} />
        <div className="min-w-0 flex-1">
          <div className="mb-4 flex items-center justify-between gap-3 lg:justify-end">
            <FilterDrawerButton filters={filters} onClick={() => setDrawerOpen(true)} />
            <SortMenu options={SORTS} value={sort} onChange={(v) => setParam("sort", v === "relevance" ? "" : v)} />
          </div>
          {countActiveFilters(filters) > 0 && <div className="mb-4"><ActiveFilterChips {...panel} /></div>}

          {isLoading ? (
            <div className={gridClass}>{Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}</div>
          ) : isError ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-16 text-center">
              <p className="text-lg font-semibold text-slate-900">The search didn&apos;t go through</p>
              <p className="mt-1 text-sm text-slate-600">Check your connection and try again.</p>
              <button type="button" onClick={() => void refetch()} className="mt-5 h-11 rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white hover:bg-slate-800">Try again</button>
            </div>
          ) : products.length > 0 ? (
            <div className={cn(gridClass, "transition-opacity", isFetching && "opacity-70")}>
              {products.map((product, i) => <ProductCard key={product.id} product={product} eager={i < 4} />)}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-16 text-center">
              <SearchIcon className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-lg font-semibold text-slate-900">{filtered ? "Nothing matches these filters" : `Nothing found for “${q}”`}</p>
              <p className="mt-1 break-words text-sm text-slate-600">
                {filtered ? "Try fewer filters." : "Try fewer or more general words, such as “phone” instead of “phone with blue case”."}
              </p>
              {filtered && (
                <button type="button" onClick={clearAll} className="mt-5 h-11 rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white hover:bg-slate-800">Clear filters</button>
              )}
              {!filtered && popularList}
            </div>
          )}

          <Pagination page={filters.page} totalPages={data?.pagination.pages ?? 1} onChange={goToPage} />
        </div>
      </div>

      <FilterDrawer {...panel} open={drawerOpen} onClose={() => setDrawerOpen(false)} resultCount={isLoading ? undefined : total} />
    </div>
  );
}

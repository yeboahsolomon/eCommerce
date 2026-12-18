"use client";

import { useState, useMemo, useCallback } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import type { CollectionKey } from "@/lib/api/products";
import { categoryHref } from "@/lib/category-links";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import Link from "next/link";
import { api } from "@/lib/api";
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
import {
  Loader2,
  Package,
  Frown,
  Home,
  LucideIcon,
  Smartphone,
  Shirt,
  UtensilsCrossed,
  Monitor,
  Sparkles,
  ShoppingBag,
  Dumbbell,
  Baby,
  BookOpen,
  Car,
  Wrench,
  X,
} from "lucide-react";

// ────────────────────────────────────────────────────────
// CONSTANTS
// ────────────────────────────────────────────────────────

/** Number of products per page — matches backend max of 20 */
const PAGE_SIZE = 24;

/** Category icons for the header badge */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  electronics: Monitor,
  fashion: Shirt,
  "food-groceries": UtensilsCrossed,
  "home-kitchen": Home,
  beauty: Sparkles,
  "phones-tablets": Smartphone,
  sports: Dumbbell,
  "baby-kids": Baby,
  books: BookOpen,
  automotive: Car,
  "tools-hardware": Wrench,
};

/** Category gradient color themes */
const CATEGORY_COLORS: Record<string, string> = {
  electronics: "from-blue-500 to-blue-600",
  fashion: "from-violet-500 to-purple-600",
  "food-groceries": "from-amber-500 to-orange-600",
  "home-kitchen": "from-emerald-500 to-green-600",
  beauty: "from-pink-500 to-rose-600",
  "phones-tablets": "from-cyan-500 to-teal-600",
  sports: "from-indigo-500 to-blue-600",
  "baby-kids": "from-rose-500 to-pink-600",
  books: "from-teal-500 to-emerald-600",
  automotive: "from-slate-500 to-slate-700",
  "tools-hardware": "from-orange-500 to-red-600",
};

// ────────────────────────────────────────────────────────
// COMPONENT
// ────────────────────────────────────────────────────────

/** The category and a page of its products, as the API sends them */
export type CategoryPageData = NonNullable<Awaited<ReturnType<typeof api.getCategoryProducts>>["data"]>;

/** initialData: the plain first page, built on the server (page.tsx); filtered views fetch here */
export default function CategoryClient({ initialData }: { initialData?: CategoryPageData | null }) {
  const params = useParams();
  const slug = params.slug as string;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // ── Filters live in the URL (?minPrice=&region=&sort=&page=…; ?collection= from the mega menu) ──
  const collection = (searchParams.get("collection") || undefined) as CollectionKey | undefined;
  const filters = useMemo(() => readFilters(new URLSearchParams(searchParams.toString())), [searchParams]);
  const page = filters.page;

  const update = useCallback(
    (changes: Partial<ListingFilters>) => {
      router.push(`${pathname}${withFilters(new URLSearchParams(searchParams.toString()), changes)}`, { scroll: false });
    },
    [router, pathname, searchParams],
  );
  // Clearing filters keeps the collection the shopper came in through
  const clearAll = useCallback(
    () => router.push(collection ? categoryHref(slug, { collection }) : pathname, { scroll: false }),
    [router, pathname, collection, slug],
  );

  const removeCollection = useCallback(() => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("collection");
    next.delete("page");
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [router, pathname, searchParams]);

  // A collection brings its own ranking until the shopper picks a sort
  const useDefaultOrder = !filters.sort && Boolean(collection);

  // ── Fetch category data using React Query ──
  const { data, isLoading, isFetching, isError } = useQuery({
    queryKey: ["category", slug, searchParams.toString()],
    queryFn: async () => {
      const { sortBy, order, ...rest } = toApiParams(filters);
      const res = await api.getCategoryProducts(slug, {
        ...rest,
        limit: PAGE_SIZE,
        ...(useDefaultOrder || !sortBy ? {} : { sortBy, order }),
        collection,
      });
      if (res.success && res.data) return res.data;
      throw new Error(res.message || "Failed to load category");
    },
    placeholderData: keepPreviousData,
    staleTime: 2 * 60 * 1000, // 2 min
    initialData: searchParams.toString() === "" ? initialData ?? undefined : undefined,
  });

  const { data: facets } = useQuery({
    queryKey: ["product-facets", slug],
    queryFn: async () => {
      const res = await api.getProductFacets({ category: slug });
      return res.success ? res.data : undefined;
    },
    staleTime: 5 * 60 * 1000,
  });

  const category = data?.category;
  const products = data?.products || [];
  const pagination = data?.pagination;
  const subcategories = (category as { children?: { id: string; name: string; slug: string; productCount?: number }[] } | undefined)?.children || [];
  const activeCollection = data?.activeCollection || null;

  const hasFilters = Boolean(activeCollection) || countActiveFilters(filters) > 0;
  const totalPages = (pagination as { pages?: number; totalPages?: number } | undefined)?.pages
    ?? (pagination as { totalPages?: number } | undefined)?.totalPages ?? 1;

  // ── Resolve visual elements ──
  const Icon = CATEGORY_ICONS[slug] || ShoppingBag;
  const gradient = CATEGORY_COLORS[slug] || "from-blue-500 to-indigo-600";

  const handlePageChange = useCallback(
    (newPage: number) => {
      update({ page: newPage });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [update],
  );

  // ── Breadcrumbs ──
  const breadcrumbItems = useMemo(() => {
    const items = [];
    items.push({ label: category?.name || slug });
    return items;
  }, [category, slug]);

  // ── Error state ──
  if (isError) {
    return (
      <div className="bg-slate-50 min-h-screen flex flex-col items-center justify-center px-4">
        <div className="text-center max-w-md">
          <div className="h-16 w-16 rounded-2xl bg-red-50 flex items-center justify-center mx-auto mb-4">
            <Frown className="h-8 w-8 text-red-400" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">
            Category Not Found
          </h1>
          <p className="text-slate-500 mb-6">
            The category you&apos;re looking for doesn&apos;t exist or has been removed.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-xl font-semibold hover:bg-blue-700 transition-colors"
          >
            <Home className="h-4 w-4" />
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-slate-50 min-h-screen pb-24 md:pb-12">
      {/* ── Breadcrumb ── */}
      <div className="max-w-store mx-auto px-4 py-4">
        <Breadcrumbs items={breadcrumbItems} />
      </div>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* CATEGORY HEADER                                            */}
      {/* ═══════════════════════════════════════════════════════════ */}
      <div className="max-w-store mx-auto px-4 mb-6">
        <div className="flex items-start gap-4">
          {/* Category Icon */}
          <div
            className={`hidden sm:flex h-14 w-14 rounded-2xl bg-gradient-to-br ${gradient} items-center justify-center shadow-lg flex-shrink-0`}
          >
            <Icon className="h-7 w-7 text-white" />
          </div>

          <div className="flex-1 min-w-0">
            {isLoading ? (
              <div className="space-y-2">
                <div className="h-8 w-48 bg-slate-200 rounded-lg animate-pulse" />
                <div className="h-4 w-32 bg-slate-100 rounded animate-pulse" />
              </div>
            ) : (
              <>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                  {category?.name}
                </h1>
                {category?.description && (
                  <p className="text-slate-500 text-sm mt-1 line-clamp-2">
                    {category.description}
                  </p>
                )}
                <p className="text-slate-400 text-sm mt-1">
                  {pagination?.total ?? 0}{" "}
                  {(pagination?.total ?? 0) === 1 ? "product" : "products"}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* SUBCATEGORY CHIPS                                          */}
      {/* ═══════════════════════════════════════════════════════════ */}
      {subcategories.length > 0 && (
        <div className="max-w-store mx-auto px-4 mb-6">
          <div className="flex gap-2 overflow-x-auto pb-1 carousel-scrollbar">
            {/* "All" chip — represents the current parent category */}
            <span
              className="flex-shrink-0 px-4 py-2 rounded-full text-sm font-semibold bg-slate-900 text-white shadow-sm cursor-default"
            >
              All {category?.name}
            </span>
            {subcategories.map(
              (sub: { id: string; name: string; slug: string; productCount?: number }) => (
                <Link
                  key={sub.id}
                  href={`/category/${sub.slug}`}
                  className="flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium bg-white text-slate-700 border border-slate-200 hover:border-slate-300 hover:bg-slate-50 hover:shadow-sm transition-all"
                >
                  {sub.name}
                  {sub.productCount !== undefined && sub.productCount > 0 && (
                    <span className="ml-1.5 text-xs text-slate-400">
                      ({sub.productCount})
                    </span>
                  )}
                </Link>
              )
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* FILTERS + RESULTS                                          */}
      {/* ═══════════════════════════════════════════════════════════ */}
      <div className="max-w-store mx-auto px-4 flex gap-8 items-start">
        <FilterSidebar filters={filters} facets={facets} onChange={update} onClear={clearAll} />

        <div className="flex-1 min-w-0">
          {/* Toolbar */}
          <div className="flex items-center justify-between gap-3 bg-white rounded-xl border border-slate-100 px-4 py-3 shadow-sm mb-4">
            <div className="flex items-center gap-3">
              <FilterDrawerButton filters={filters} onClick={() => setDrawerOpen(true)} />
              <span className="hidden sm:flex items-center gap-2 text-sm text-slate-500">
                <Package className="h-4 w-4" />
                {isLoading ? (
                  <span className="inline-block h-4 w-16 bg-slate-100 rounded animate-pulse" />
                ) : products.length > 0 ? (
                  <>
                    Showing{" "}
                    <span className="font-semibold text-slate-700">
                      {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, pagination?.total ?? 0)}
                    </span>{" "}
                    of <span className="font-semibold text-slate-700">{pagination?.total ?? 0}</span>
                  </>
                ) : (
                  "No results"
                )}
                {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-blue-600" />}
              </span>
            </div>
            <SortSelect
              value={filters.sort}
              onChange={(sort) => update({ sort })}
              defaultLabel={activeCollection ? `${activeCollection.label} order` : undefined}
            />
          </div>

          {/* Active filters (collection from the mega menu + sidebar filters) */}
          {hasFilters && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {activeCollection && (
                <button
                  onClick={removeCollection}
                  className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100"
                  aria-label={`Remove ${activeCollection.label} filter`}
                >
                  {activeCollection.label} <X className="h-3.5 w-3.5" />
                </button>
              )}
              <ActiveFilterChips filters={filters} facets={facets} onChange={update} onClear={() => router.push(pathname, { scroll: false })} />
            </div>
          )}

          {/* Product grid */}
          {isLoading ? (
            <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          ) : products.length > 0 ? (
            <ProductGrid products={products} />
          ) : (
            /* Empty state */
            <div className="text-center py-20 bg-white rounded-2xl shadow-sm border border-slate-100">
              <div className="h-16 w-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-4">
                <Package className="h-8 w-8 text-slate-300" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 mb-2">No Products Found</h2>
              <p className="text-slate-500 mb-6 max-w-sm mx-auto">
                {hasFilters ? (
                  <>No products in <span className="font-medium text-slate-700">{category?.name}</span> match these filters.</>
                ) : (
                  <>
                    There are currently no products in{" "}
                    <span className="font-medium text-slate-700">{category?.name}</span>. Check back later as sellers add new items!
                  </>
                )}
              </p>
              <Link
                href={hasFilters ? categoryHref(slug) : "/products"}
                className="inline-flex items-center gap-2 bg-slate-900 text-white px-6 py-3 rounded-xl font-semibold hover:bg-slate-800 transition-colors"
              >
                <Home className="h-4 w-4" />
                {hasFilters ? `See all ${category?.name ?? "products"}` : "Browse All Products"}
              </Link>
            </div>
          )}

          <Pagination page={page} totalPages={totalPages} onChange={handlePageChange} />
        </div>
      </div>

      <FilterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        filters={filters}
        facets={facets}
        onChange={update}
        onClear={clearAll}
        resultCount={isLoading ? undefined : pagination?.total}
      />
    </div>
  );
}


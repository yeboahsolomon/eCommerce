/**
 * Listing filters (products, category pages) live in the URL, so a filtered
 * page can be shared, bookmarked and restored with the back button.
 */

export const SORT_OPTIONS = [
  { key: "newest", label: "Newest first", sortBy: "createdAt", order: "desc" },
  { key: "best-selling", label: "Best selling", sortBy: "salesCount", order: "desc" },
  { key: "price-asc", label: "Price: low to high", sortBy: "priceInPesewas", order: "asc" },
  { key: "price-desc", label: "Price: high to low", sortBy: "priceInPesewas", order: "desc" },
  { key: "top-rated", label: "Top rated", sortBy: "averageRating", order: "desc" },
  { key: "name", label: "Name: A–Z", sortBy: "name", order: "asc" },
] as const;

export type SortKey = (typeof SORT_OPTIONS)[number]["key"];

export interface ListingFilters {
  minPrice?: number; // pesewas
  maxPrice?: number; // pesewas
  regions: string[];
  seller?: string;
  minRating?: number;
  inStock: boolean;
  onSale: boolean;
  sort?: SortKey;
  page: number;
}

const int = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : undefined);

export function readFilters(params: URLSearchParams): ListingFilters {
  const sort = params.get("sort");
  const rating = int(params.get("minRating"));
  return {
    minPrice: int(params.get("minPrice")),
    maxPrice: int(params.get("maxPrice")),
    regions: (params.get("region") || "").split(",").map((r) => r.trim()).filter(Boolean),
    seller: params.get("seller") || undefined,
    minRating: rating && rating >= 1 && rating <= 5 ? rating : undefined,
    inStock: params.get("inStock") === "true",
    onSale: params.get("onSale") === "true",
    sort: SORT_OPTIONS.some((o) => o.key === sort) ? (sort as SortKey) : undefined,
    page: Math.max(1, int(params.get("page")) ?? 1),
  };
}

/** Query params for the API from the filters. */
export function toApiParams(f: ListingFilters) {
  const sort = SORT_OPTIONS.find((o) => o.key === f.sort);
  return {
    page: f.page,
    ...(f.minPrice !== undefined && { minPrice: f.minPrice }),
    ...(f.maxPrice !== undefined && { maxPrice: f.maxPrice }),
    ...(f.regions.length > 0 && { region: f.regions.join(",") }),
    ...(f.seller && { seller: f.seller }),
    ...(f.minRating && { minRating: f.minRating }),
    ...(f.inStock && { inStock: true }),
    ...(f.onSale && { onSale: true }),
    ...(sort && { sortBy: sort.sortBy, order: sort.order }),
  };
}

/**
 * New search string after changing some filters. Any filter change goes back
 * to page 1; other params already in the URL (e.g. collection) are kept.
 */
export function withFilters(current: URLSearchParams, changes: Partial<ListingFilters>): string {
  const next = new URLSearchParams(current.toString());
  const set = (key: string, value: string | undefined) => (value ? next.set(key, value) : next.delete(key));

  for (const [key, value] of Object.entries(changes)) {
    switch (key) {
      case "regions": set("region", (value as string[]).join(",") || undefined); break;
      case "inStock":
      case "onSale": set(key, value ? "true" : undefined); break;
      case "page": break;
      default: set(key, value === undefined || value === null ? undefined : String(value));
    }
  }
  if (changes.page && changes.page > 1) next.set("page", String(changes.page));
  else next.delete("page");

  const qs = next.toString();
  return qs ? `?${qs}` : "";
}

export function countActiveFilters(f: ListingFilters): number {
  return (
    (f.minPrice !== undefined || f.maxPrice !== undefined ? 1 : 0) +
    f.regions.length +
    (f.seller ? 1 : 0) +
    (f.minRating ? 1 : 0) +
    (f.inStock ? 1 : 0) +
    (f.onSale ? 1 : 0)
  );
}

export const formatCedis = (pesewas: number) =>
  `₵${(pesewas / 100).toLocaleString("en-GH", { maximumFractionDigits: 0 })}`;

import type { MetadataRoute } from "next";
import { serverGet } from "@/lib/server-api";
import type { Category, Pagination, Product } from "@/types";
import type { StoreCard } from "@/types/seller";

/** Each API answer is kept an hour: search engines fetch this often, products change slowly */
const KEEP = 3600;
import { SITE } from "@/lib/site";

// Built when a search engine asks for it, never during `next build` (the API
// may not be running then).
export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;
/** Search engines accept 50,000 links per sitemap. */
const MAX_PRODUCTS = 45_000;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const page = (path: string, priority: number, lastModified?: string) => ({
    url: `${SITE.url}${path}`, priority, ...(lastModified ? { lastModified } : {}),
  });

  const products: MetadataRoute.Sitemap = [];
  for (let n = 1; products.length < MAX_PRODUCTS; n++) {
    const res = await serverGet<{ products: Product[]; pagination: Pagination & { totalPages?: number } }>(`/products?page=${n}&limit=${PAGE_SIZE}`, KEEP);
    // A failed page must not pass for the end: search engines would drop the rest.
    if (!res.success) throw new Error(`Sitemap: ${res.message}`);
    const list = res.data?.products ?? [];
    products.push(...list.map((p) => page(`/product/${p.slug}`, 0.8, p.updatedAt)));
    const { pages, totalPages } = res.data?.pagination ?? {};
    if (list.length === 0 || n >= (pages ?? totalPages ?? 1)) break;
  }
  const stores: MetadataRoute.Sitemap = [];
  for (let n = 1; ; n++) {
    const res = await serverGet<{ stores: StoreCard[]; pagination: Pagination }>(`/stores?page=${n}&limit=${PAGE_SIZE}`, KEEP);
    if (!res.success || !res.data) throw new Error(`Sitemap: ${res.message}`);
    stores.push(...res.data.stores.map((s) => page(`/shop/${s.slug}`, 0.7)));
    if (n >= res.data.pagination.pages) break;
  }
  const categories = (await serverGet<{ categories: Category[] }>("/categories", KEEP)).data?.categories ?? [];

  return [
    page("/", 1),
    ...["/products", "/categories", "/stores", "/flash-sales"].map((path) => page(path, 0.9)),
    ...categories.map((c) => page(`/category/${c.slug}`, 0.7)),
    ...stores,
    ...products,
    ...["/help", "/returns", "/terms", "/privacy"].map((path) => page(path, 0.3)),
  ];
}

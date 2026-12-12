import type { CollectionKey } from './api/products';

/**
 * URL for a category page, optionally narrowed to a featured collection or a
 * price band (prices in pesewas, max exclusive). Used by the mega menu, the
 * footer and the hero so every category link resolves to /category/<slug>.
 */
export function categoryHref(
  slug: string,
  filters: { collection?: CollectionKey; minPrice?: number; maxPrice?: number } = {},
): string {
  const params = new URLSearchParams();
  if (filters.collection) params.set('collection', filters.collection);
  if (filters.minPrice !== undefined) params.set('minPrice', String(filters.minPrice));
  if (filters.maxPrice !== undefined) params.set('maxPrice', String(filters.maxPrice));
  const qs = params.toString();
  return `/category/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`;
}

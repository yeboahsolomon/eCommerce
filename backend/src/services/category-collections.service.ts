import { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';

/**
 * Featured collections for a category (used by the storefront mega menu and
 * the category page's ?collection= filter).
 *
 * Each collection is a deterministic rule over the category's products
 * (including its subcategories). The menu only lists collections that
 * currently have products, so every link leads somewhere non-empty.
 */

export const COLLECTION_KEYS = ['new-arrivals', 'best-sellers', 'top-rated', 'trending', 'deals'] as const;
export type CollectionKey = (typeof COLLECTION_KEYS)[number];

const NEW_ARRIVAL_WINDOW_DAYS = 30;
const TOP_RATED_MIN_RATING = 4;

interface CollectionRule {
  label: string;
  description: string;
  where: () => Prisma.ProductWhereInput;
  orderBy: Prisma.ProductOrderByWithRelationInput[];
}

export const COLLECTION_RULES: Record<CollectionKey, CollectionRule> = {
  'new-arrivals': {
    label: 'New Arrivals',
    description: `Added in the last ${NEW_ARRIVAL_WINDOW_DAYS} days`,
    where: () => ({ createdAt: { gte: new Date(Date.now() - NEW_ARRIVAL_WINDOW_DAYS * 86_400_000) } }),
    orderBy: [{ createdAt: 'desc' }],
  },
  'best-sellers': {
    label: 'Best Sellers',
    description: 'Most purchased',
    where: () => ({ salesCount: { gt: 0 } }),
    orderBy: [{ salesCount: 'desc' }, { averageRating: 'desc' }],
  },
  'top-rated': {
    label: 'Top Rated',
    description: `Rated ${TOP_RATED_MIN_RATING}★ and above`,
    where: () => ({ reviewCount: { gt: 0 }, averageRating: { gte: TOP_RATED_MIN_RATING } }),
    orderBy: [{ averageRating: 'desc' }, { reviewCount: 'desc' }],
  },
  trending: {
    label: 'Trending Now',
    description: 'Most viewed right now',
    where: () => ({ views: { gt: 0 } }),
    orderBy: [{ views: 'desc' }, { salesCount: 'desc' }],
  },
  deals: {
    label: 'Deals & Discounts',
    description: 'Priced below their usual price',
    // Field reference: compare-at price strictly above the selling price
    where: () => ({ comparePriceInPesewas: { gt: prisma.product.fields.priceInPesewas } }),
    orderBy: [{ comparePriceInPesewas: 'desc' }],
  },
};

export function isCollectionKey(value: unknown): value is CollectionKey {
  return typeof value === 'string' && (COLLECTION_KEYS as readonly string[]).includes(value);
}

// ─────────────────────────── Price bands ───────────────────────────

export interface PriceBand {
  label: string;
  minPrice?: number; // pesewas, inclusive
  maxPrice?: number; // pesewas, exclusive
  count: number;
}

/** Round a cedi amount to a "nice" shopper-friendly boundary: 1, 2, 2.5 or 5 × 10^k. */
function niceCedis(value: number): number {
  if (value <= 0) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const steps = [1, 2, 2.5, 5, 10];
  const normalized = value / magnitude;
  const step = steps.reduce((best, s) => (Math.abs(s - normalized) < Math.abs(best - normalized) ? s : best));
  return step * magnitude;
}

const formatCedis = (pesewas: number) => `₵${(pesewas / 100).toLocaleString('en-GH', { maximumFractionDigits: 0 })}`;

/**
 * Split prices into up to three bands at the 33rd and 66th percentiles,
 * snapped to nice round numbers so bands read "Under ₵100", "₵100 – ₵500", ...
 * Bands that would be empty after rounding are dropped.
 */
export function computePriceBands(pricesInPesewas: number[]): PriceBand[] {
  const prices = [...pricesInPesewas].sort((a, b) => a - b);
  if (prices.length < 4) return [];

  const quantile = (q: number) => prices[Math.min(prices.length - 1, Math.floor(q * prices.length))];
  const cuts = [...new Set([quantile(1 / 3), quantile(2 / 3)].map((p) => Math.round(niceCedis(p / 100) * 100)))]
    .filter((c) => c > prices[0] && c <= prices[prices.length - 1])
    .sort((a, b) => a - b);
  if (cuts.length === 0) return [];

  const bounds = [undefined, ...cuts, undefined] as (number | undefined)[];
  const bands: PriceBand[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const min = bounds[i];
    const max = bounds[i + 1];
    const count = prices.filter((p) => (min === undefined || p >= min) && (max === undefined || p < max)).length;
    if (count === 0) continue;
    const label =
      min === undefined ? `Under ${formatCedis(max!)}` : max === undefined ? `${formatCedis(min)} & above` : `${formatCedis(min)} – ${formatCedis(max)}`;
    bands.push({ label, minPrice: min, maxPrice: max, count });
  }
  return bands;
}

// ─────────────────────────── Menu data ───────────────────────────

export async function getCategoryMenu(categoryIds: string[]) {
  const base: Prisma.ProductWhereInput = { categoryId: { in: categoryIds }, ...VISIBLE_PRODUCT };

  const [counts, prices] = await Promise.all([
    Promise.all(
      COLLECTION_KEYS.map(async (key) => ({
        key,
        label: COLLECTION_RULES[key].label,
        description: COLLECTION_RULES[key].description,
        count: await prisma.product.count({ where: { AND: [base, COLLECTION_RULES[key].where()] } }),
      })),
    ),
    prisma.product.findMany({ where: base, select: { priceInPesewas: true } }),
  ]);

  return {
    collections: counts.filter((c) => c.count > 0),
    priceBands: computePriceBands(prices.map((p) => p.priceInPesewas)),
  };
}

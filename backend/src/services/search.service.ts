import { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { listingFilters, LISTING_INCLUDE, toListingProduct } from './product.service.js';
import { redisService } from './redis.service.js';

export const SEARCH_SORTS = ['relevance', 'newest', 'price_asc', 'price_desc', 'rating', 'best_selling'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

/** A search reads at most this many matches; nobody pages past them. */
export const MAX_MATCHES = 1000;
const MAX_WORDS = 6;
/** Shorter words must be spelled right: "bag" would look like too many things. */
const TYPO_MIN_LENGTH = 4;
/** How alike a misspelt word and a word in a name must be, 0 to 1 (pg_trgm word similarity) */
const TYPO_THRESHOLD = '0.5';
const SUGGESTIONS_TTL = 300;

/** "Red  shoes, size-9!" → ["red", "shoes", "size-9"] */
export function searchWords(q: string): string[] {
  const words = q
    .toLowerCase()
    .split(/[\s,]+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  return [...new Set(words)].slice(0, MAX_WORDS);
}

/** A LIKE pattern that finds `text` anywhere, with %, _ and \ meaning themselves */
const anywhere = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const startsWith = (text: string) => `${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
/** A regular expression for a word that starts with `text`: "red" finds "Red" and "reddish" but not "Structured" */
const wordStart = (text: string) => `\\m${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;

/**
 * Products shoppers can see that match the search, best first. Every word must
 * be in the name ("phone" finds "iPhone"; a word under 4 letters must begin a
 * word there, so "red" doesn't find "Powered"), begin a word of the description,
 * category or store name, or be a near miss of a word in the name ("snekers"
 * finds "Sneakers"). The name counts most. `namesOnly`: for suggestions.
 * The GIN trigram indexes on Product.name and description keep this fast.
 */
export async function rankedMatches(q: string, limit = MAX_MATCHES, namesOnly = false): Promise<{ id: string; score: number }[]> {
  const words = searchWords(q);
  if (!words.length) return [];
  const phrase = words.join(' ');

  /** The name may hold a longer word anywhere inside a word; everything else at the start of one. */
  const inName = (w: string) => (w.length >= TYPO_MIN_LENGTH ? Prisma.sql`p.name ILIKE ${anywhere(w)}` : Prisma.sql`p.name ~* ${wordStart(w)}`);
  const sum = (weight: number, column: Prisma.Sql | null) =>
    Prisma.join(
      words.map((w) => Prisma.sql`(CASE WHEN ${column ? Prisma.sql`${column} ~* ${wordStart(w)}` : inName(w)} THEN ${weight} ELSE 0 END)`),
      ' + ',
    );
  const everyWord = Prisma.join(
    words.map((w) => {
      const nearMiss = w.length >= TYPO_MIN_LENGTH ? Prisma.sql` OR ${w} <% p.name` : Prisma.empty;
      if (namesOnly) return Prisma.sql`(${inName(w)}${nearMiss})`;
      const start = wordStart(w);
      return Prisma.sql`(${inName(w)} OR p.description ~* ${start} OR c.name ~* ${start} OR s."businessName" ~* ${start}${nearMiss})`;
    }),
    ' AND ',
  );

  const query = Prisma.sql`
    SELECT p.id, (
        (CASE WHEN lower(p.name) = ${phrase} THEN 100 ELSE 0 END)
      + (CASE WHEN p.name ILIKE ${startsWith(phrase)} THEN 30 WHEN p.name ILIKE ${anywhere(phrase)} THEN 20 ELSE 0 END)
      + ${sum(10, null)} + ${sum(4, Prisma.sql`c.name`)} + ${sum(3, Prisma.sql`s."businessName"`)} + ${sum(2, Prisma.sql`p.description`)}
      + 10 * word_similarity(${phrase}, p.name)
      + (CASE WHEN p."isFeatured" THEN 2 ELSE 0 END)
      + ln(1 + p."salesCount") + p."averageRating"::float / 2
    )::float AS score
    FROM "Product" p
    JOIN "Category" c ON c.id = p."categoryId"
    LEFT JOIN "SellerProfile" s ON s.id = p."sellerId"
    WHERE p."isActive"
      AND (s.id IS NULL OR (s."isActive" AND NOT s."isPaused"))
      AND ((${everyWord}) OR lower(p.sku) = ${phrase})
    ORDER BY score DESC, p.id
    LIMIT ${limit}`;

  // The threshold is set for this transaction only: connections are shared.
  const [, rows] = await prisma.$transaction([
    prisma.$queryRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${TYPO_THRESHOLD}, true)`,
    prisma.$queryRaw<{ id: string; score: number }[]>(query),
  ]);
  return rows;
}

export interface SearchInput {
  q: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: string;
  inStock?: string;
  onSale?: string;
  sort: SearchSort;
  page: number;
  limit: number;
}

type Row = { id: string; priceInPesewas: number; averageRating: Prisma.Decimal; createdAt: Date; salesCount: number };

const ORDER: Record<Exclude<SearchSort, 'relevance'>, (a: Row, b: Row) => number> = {
  newest: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  price_asc: (a, b) => a.priceInPesewas - b.priceInPesewas,
  price_desc: (a, b) => b.priceInPesewas - a.priceInPesewas,
  rating: (a, b) => Number(b.averageRating) - Number(a.averageRating),
  best_selling: (a, b) => b.salesCount - a.salesCount,
};

export const searchService = {
  async search({ q, category, minPrice, maxPrice, minRating, inStock, onSale, sort, page, limit }: SearchInput) {
    const ranked = await rankedMatches(q);
    const rank = new Map(ranked.map((r, i) => [r.id, i]));

    const filters: Prisma.ProductWhereInput[] = [
      { id: { in: ranked.map((r) => r.id) } },
      ...listingFilters({ inStock, minRating, onSale }),
    ];
    if (minPrice !== undefined || maxPrice !== undefined) filters.push({ priceInPesewas: { gte: minPrice, lte: maxPrice } });

    let inCategory: Prisma.ProductWhereInput = {};
    if (category) {
      const cat = await prisma.category.findFirst({
        where: { OR: [{ slug: category }, { id: category }] },
        select: { id: true, children: { select: { id: true } } },
      });
      // An unknown category has nothing in it
      inCategory = { categoryId: { in: cat ? [cat.id, ...cat.children.map((c) => c.id)] : [] } };
    }

    const [rows, byCategory] = ranked.length
      ? await Promise.all([
          prisma.product.findMany({
            where: { AND: [...filters, inCategory] },
            select: { id: true, priceInPesewas: true, averageRating: true, createdAt: true, salesCount: true },
          }),
          // Counted without the category filter, so the shopper can switch category
          prisma.product.groupBy({ by: ['categoryId'], where: { AND: filters }, _count: { _all: true } }),
        ])
      : [[], []];

    const byRank = (a: Row, b: Row) => rank.get(a.id)! - rank.get(b.id)!;
    const ordered = sort === 'relevance' ? rows.sort(byRank) : rows.sort((a, b) => ORDER[sort](a, b) || byRank(a, b));
    const pageIds = ordered.slice((page - 1) * limit, page * limit).map((r) => r.id);

    const [products, categoryNames] = await Promise.all([
      pageIds.length ? prisma.product.findMany({ where: { id: { in: pageIds } }, include: LISTING_INCLUDE }) : [],
      byCategory.length
        ? prisma.category.findMany({ where: { id: { in: byCategory.map((g) => g.categoryId) } }, select: { id: true, slug: true, name: true } })
        : [],
    ]);
    const at = new Map(pageIds.map((id, i) => [id, i]));
    const counts = new Map(byCategory.map((g) => [g.categoryId, g._count._all]));

    return {
      query: q,
      products: products.sort((a, b) => at.get(a.id)! - at.get(b.id)!).map(toListingProduct),
      categories: categoryNames
        .map((c) => ({ slug: c.slug, name: c.name, count: counts.get(c.id) ?? 0 }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .slice(0, 12),
      pagination: { page, limit, total: rows.length, pages: Math.ceil(rows.length / limit) },
    };
  },

  /** What to offer while the shopper types: products, categories and stores. Kept for a few minutes. */
  async suggestions(q: string) {
    const key = `search:suggest:${searchWords(q).join(' ')}`;
    const cached = await redisService.get<unknown[]>(key);
    if (cached) return cached;

    const [ranked, categories, stores] = await Promise.all([
      rankedMatches(q, 5, true),
      prisma.category.findMany({
        where: { isActive: true, name: { contains: q, mode: 'insensitive' } },
        select: { id: true, name: true, slug: true },
        orderBy: { name: 'asc' },
        take: 3,
      }),
      prisma.sellerProfile.findMany({
        where: { isActive: true, isPaused: false, businessName: { contains: q, mode: 'insensitive' } },
        select: { id: true, businessName: true, slug: true },
        orderBy: { businessName: 'asc' },
        take: 2,
      }),
    ]);
    const names = ranked.length
      ? await prisma.product.findMany({ where: { id: { in: ranked.map((r) => r.id) } }, select: { id: true, name: true, slug: true } })
      : [];
    const order = new Map(ranked.map((r, i) => [r.id, i]));

    const suggestions = [
      ...names.sort((a, b) => order.get(a.id)! - order.get(b.id)!).map((p) => ({ type: 'product' as const, id: p.id, text: p.name, slug: p.slug })),
      ...categories.map((c) => ({ type: 'category' as const, id: c.id, text: c.name, slug: c.slug })),
      ...stores.map((s) => ({ type: 'store' as const, id: s.id, text: s.businessName, slug: s.slug })),
    ];
    await redisService.set(key, suggestions, SUGGESTIONS_TTL);
    return suggestions;
  },
};

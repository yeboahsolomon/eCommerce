import { createHash } from 'crypto';
import prisma from '../config/database.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';
import { rankedMatches } from './search.service.js';

/** Days of searches that count towards trending */
export const TREND_DAYS = 7;
/** Visitor-days a term needs before it can trend, so one person can't put a word there */
export const MIN_SEARCHES = 3;
const KEEP_DAYS = 30;
const TREND_SIZE = 8;
const TREND_TTL_MS = 10 * 60 * 1000;
const MAX_SEEN = 50_000;

export interface TrendingSearch { text: string; slug: string }

/**
 * The form a search is counted under: lower case, single spaces.
 * Null for what should never be shown to others: one letter, long text,
 * and anything that looks like contact details (an email or a phone number).
 */
export function trendTerm(q: string): string | null {
  const term = q.toLowerCase().replace(/\s+/g, ' ').trim();
  if (term.length < 2 || term.length > 50 || term.split(' ').length > 5) return null;
  if (/@|https?:|www\.|\d[\d\s-]{6,}\d/.test(term)) return null;
  if (!/\p{L}/u.test(term)) return null;
  return term;
}

const today = () => new Date().toISOString().slice(0, 10);

// One count per visitor, term and day. Only a short hash is kept, and only in memory.
let seenDay = '';
const seen = new Set<string>();
function firstToday(visitor: string, term: string, day: string): boolean {
  if (day !== seenDay || seen.size >= MAX_SEEN) {
    seen.clear();
    seenDay = day;
  }
  const key = createHash('sha256').update(`${day}|${visitor}|${term}`).digest('base64').slice(0, 16);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

let trending: { at: number; list: TrendingSearch[] } | null = null;
let prunedDay = '';

export const searchTrendsService = {
  /** Counts a search. Never throws: a failed count must not fail the search. */
  async record(q: string, visitor: string): Promise<void> {
    const term = trendTerm(q);
    const day = today();
    if (!term || !firstToday(visitor, term, day)) return;
    try {
      await prisma.$executeRaw`
        INSERT INTO "SearchTermDay" ("term", "day", "count") VALUES (${term}, ${day}::date, 1)
        ON CONFLICT ("term", "day") DO UPDATE SET "count" = "SearchTermDay"."count" + 1`;
    } catch (error) {
      console.error('Search count failed:', error);
    }
  },

  /**
   * The terms most searched in the last week that still find products.
   * Until there are enough of them, the list is topped up with well-liked products.
   */
  async trending(): Promise<TrendingSearch[]> {
    if (trending && Date.now() - trending.at < TREND_TTL_MS) return trending.list;

    const day = today();
    if (prunedDay !== day) {
      prunedDay = day;
      const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000);
      await prisma.searchTermDay.deleteMany({ where: { day: { lt: cutoff } } }).catch(() => undefined);
    }

    const since = new Date(Date.now() - (TREND_DAYS - 1) * 86_400_000);
    since.setUTCHours(0, 0, 0, 0);
    const top = await prisma.searchTermDay.groupBy({
      by: ['term'],
      where: { day: { gte: since } },
      _sum: { count: true },
      having: { count: { _sum: { gte: MIN_SEARCHES } } },
      orderBy: [{ _sum: { count: 'desc' } }, { term: 'asc' }],
      take: TREND_SIZE * 3,
    });

    const list: TrendingSearch[] = [];
    for (const row of top) {
      if (list.length >= TREND_SIZE) break;
      // A term only trends while it still finds something
      if ((await rankedMatches(row.term, 1)).length > 0) list.push({ text: row.term, slug: row.term });
    }

    if (list.length < TREND_SIZE) {
      const liked = await prisma.product.findMany({
        where: VISIBLE_PRODUCT,
        select: { name: true, slug: true },
        orderBy: [{ isFeatured: 'desc' }, { reviewCount: 'desc' }, { averageRating: 'desc' }, { id: 'asc' }],
        take: TREND_SIZE,
      });
      for (const p of liked) {
        if (list.length >= TREND_SIZE) break;
        if (!list.some((t) => t.text === p.name.toLowerCase())) list.push({ text: p.name, slug: p.slug });
      }
    }

    trending = { at: Date.now(), list };
    return list;
  },

  /** For tests */
  reset() {
    trending = null;
    prunedDay = '';
    seen.clear();
    seenDay = '';
  },
};

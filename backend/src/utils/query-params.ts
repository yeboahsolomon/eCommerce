import type { Request } from 'express';

// Query strings can hold anything: "?page=-1", "?limit=1000000", or
// "?search[]=x" (an array). These read them into safe values.

const MAX_SEARCH_LENGTH = 100;
const MAX_PAGE = 100_000;

/** A whole number between 1 and `max`, or the fallback. */
export function queryInt(value: unknown, fallback: number, max: number): number {
  const n = typeof value === 'string' ? parseInt(value, 10) : NaN;
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback;
}

/** Trimmed text, cut to a sensible length; undefined when empty or not text. */
export function queryText(value: unknown, maxLength = MAX_SEARCH_LENGTH): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, maxLength) || undefined;
}

/** The value if it is one of `allowed` (any letter case), otherwise undefined. */
export function queryOneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  if (typeof value !== 'string') return undefined;
  return allowed.find((option) => option.toLowerCase() === value.toLowerCase());
}

export function queryPage(req: Request, { limit = 20, maxLimit = 100 } = {}) {
  return {
    page: queryInt(req.query.page, 1, MAX_PAGE),
    limit: queryInt(req.query.limit, limit, maxLimit),
  };
}

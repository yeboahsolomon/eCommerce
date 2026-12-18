import { NextFunction, Request, Response, Router } from 'express';
import { publicCache } from '../middleware/http-cache.middleware.js';
import { z } from 'zod';
import { cacheSearch } from '../middleware/cache.middleware.js';
import { searchLimiter, suggestionLimiter } from '../middleware/rate-limit.middleware.js';
import { validateQuery } from '../middleware/validate.middleware.js';
import { MAX_MATCHES, SEARCH_SORTS, searchService } from '../services/search.service.js';
import { searchTrendsService } from '../services/search-trends.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { queryText } from '../utils/query-params.js';

const router = Router();

const pesewas = z.string().regex(/^\d{1,9}$/).transform(Number);
const flag = z.enum(['true', 'false']);
const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  category: z.string().max(100).optional(),
  minPrice: pesewas.optional(),
  maxPrice: pesewas.optional(),
  minRating: z.string().regex(/^[1-5]$/).optional(),
  inStock: flag.optional(),
  onSale: flag.optional(),
  sort: z.enum(SEARCH_SORTS).optional(),
  page: z.string().regex(/^\d{1,4}$/).transform(Number).optional(),
  limit: z.string().regex(/^\d{1,2}$/).transform(Number).optional(),
});

/** GET /api/search?q=&category=&minPrice=&maxPrice=&minRating=&inStock=&onSale=&sort=&page=&limit= */
/** Counts the first page of a search for trending, before a cached answer can skip the count */
function countSearch(req: Request, _res: Response, next: NextFunction) {
  const page = req.query.page;
  if (typeof req.query.q === 'string' && (page === undefined || page === '1')) {
    void searchTrendsService.record(req.query.q, req.ip ?? 'unknown');
  }
  next();
}

router.get('/', searchLimiter, validateQuery(searchQuerySchema), countSearch, publicCache(60), cacheSearch, asyncHandler(async (req, res) => {
  const query = searchQuerySchema.parse(req.query);
  const limit = Math.min(Math.max(query.limit ?? 24, 1), 48);
  const data = await searchService.search({
    ...query,
    sort: query.sort ?? 'relevance',
    limit,
    // Never past the last match a search reads
    page: Math.min(Math.max(query.page ?? 1, 1), Math.ceil(MAX_MATCHES / limit)),
  });
  res.json({ success: true, data });
}));

/** GET /api/search/suggestions?q= : while the shopper types */
router.get('/suggestions', suggestionLimiter, asyncHandler(async (req, res) => {
  const q = queryText(req.query.q) ?? '';
  const suggestions = q.length < 2 ? [] : await searchService.suggestions(q);
  // Browsers may reuse an answer for a minute while the shopper types and deletes
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ success: true, data: { suggestions } });
}));

/** GET /api/search/popular: what shoppers searched most this week, offered before they type */
router.get('/popular', publicCache(300), cacheSearch, asyncHandler(async (_req, res) => {
  res.json({ success: true, data: { popular: await searchTrendsService.trending() } });
}));

export default router;

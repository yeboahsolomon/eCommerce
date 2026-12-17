/**
 * Search: what reaches the database, filters, sorting, suggestions and limits.
 * The SQL itself was checked against PostgreSQL; here Prisma is mocked.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { mockPrisma, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
vi.mock('../middleware/rate-limit.middleware.js', () => {
  const pass = (_req: any, _res: any, next: any) => next();
  return { searchLimiter: pass, suggestionLimiter: pass, generalLimiter: pass, authLimiter: pass };
});
vi.mock('../middleware/cache.middleware.js', () => ({ cacheSearch: (_req: any, _res: any, next: any) => next() }));

import searchRoutes from '../routes/search.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { searchWords } from '../services/search.service.js';
import { searchTrendsService, trendTerm } from '../services/search-trends.service.js';

const app = express();
app.use('/api/search', searchRoutes);
app.use(errorHandler);

const product = (id: string, fields: Record<string, unknown> = {}) => ({
  id, name: id, slug: id, priceInPesewas: 1000, comparePriceInPesewas: null, trackInventory: true, allowBackorder: false,
  stockQuantity: 5, hasVariants: false, images: [], averageRating: 0, createdAt: new Date(2026, 0, 1), salesCount: 0, ...fields,
});

/** The matches the database ranks, best first */
const ranked = (...ids: string[]) => mockPrisma.$transaction.mockResolvedValue([[], ids.map((id, i) => ({ id, score: 100 - i }))]);

beforeEach(() => {
  resetAllMocks();
  searchTrendsService.reset();
  mockPrisma.$queryRaw = vi.fn().mockReturnValue('query');
  mockPrisma.product.groupBy.mockResolvedValue([]);
  mockPrisma.category.findMany.mockResolvedValue([]);
  mockPrisma.sellerProfile.findMany.mockResolvedValue([]);
});

describe('words', () => {
  it('splits the search into distinct words without stray punctuation', () => {
    expect(searchWords('  Red  shoes, RED size-9! ')).toEqual(['red', 'shoes', 'size-9']);
    expect(searchWords('?!')).toEqual([]);
    expect(searchWords('a b c d e f g h')).toHaveLength(6);
  });

  it('sends the words to the database as values, never as SQL', async () => {
    ranked();
    await request(app).get('/api/search').query({ q: "x'; DROP TABLE \"Product\"; --" });
    const sql = mockPrisma.$queryRaw.mock.calls.map(([s]: any[]) => s).find((s: any) => Array.isArray(s?.strings) && s.strings.join('').includes('FROM "Product"'));
    expect(sql.strings.join('?')).not.toMatch(/drop/i);
    expect(sql.values.join(' ')).toContain('drop');
  });
});

describe('GET /api/search', () => {
  it('asks for a search text, and refuses odd values', async () => {
    for (const query of [{}, { q: '' }, { q: 'x', sort: 'cheap' }, { q: 'x', page: '-1' }, { q: 'x', minRating: '9' }, { q: 'x'.repeat(101) }]) {
      expect((await request(app).get('/api/search').query(query)).status).toBe(400);
    }
  });

  it('keeps the best match first and sends what product cards need', async () => {
    ranked('b', 'a');
    mockPrisma.product.findMany
      .mockResolvedValueOnce([product('a'), product('b')])
      .mockResolvedValueOnce([product('a', { trackInventory: false, stockQuantity: 0 }), product('b', { hasVariants: true })]);
    const res = await request(app).get('/api/search?q=shoe');
    expect(res.status).toBe(200);
    expect(res.body.data.products.map((p: any) => [p.id, p.inStock, p.hasVariants])).toEqual([['b', true, true], ['a', true, false]]);
    expect(mockPrisma.product.findMany.mock.calls[1][0].include.seller).toBeDefined();
  });

  it('sorts by price when asked, and pages after sorting', async () => {
    ranked('a', 'b', 'c');
    mockPrisma.product.findMany
      .mockResolvedValueOnce([product('a', { priceInPesewas: 900 }), product('b', { priceInPesewas: 100 }), product('c', { priceInPesewas: 500 })])
      .mockResolvedValueOnce([product('c'), product('a')]);
    const res = await request(app).get('/api/search?q=x&sort=price_asc&limit=2&page=2');
    expect(mockPrisma.product.findMany.mock.calls[1][0].where.id.in).toEqual(['a']);
    expect(res.body.data.pagination).toEqual({ page: 2, limit: 2, total: 3, pages: 2 });
  });

  it('applies the filters, and finds nothing in an unknown category', async () => {
    ranked('a');
    mockPrisma.category.findFirst.mockResolvedValue(null);
    mockPrisma.product.findMany.mockResolvedValue([]);
    await request(app).get('/api/search?q=x&inStock=true&onSale=true&minRating=4&minPrice=100&maxPrice=900&category=nope');
    const where = JSON.stringify(mockPrisma.product.findMany.mock.calls[0][0].where);
    for (const part of ['"trackInventory":false', '"gte":4', '"gte":100', '"lte":900', '"categoryId":{"in":[]}']) expect(where).toContain(part);
    // Category counts ignore the chosen category, so the shopper can switch
    expect(JSON.stringify(mockPrisma.product.groupBy.mock.calls[0][0].where)).not.toContain('categoryId');
  });

  it('answers quickly when nothing matches', async () => {
    ranked();
    const res = await request(app).get('/api/search?q=zzzz');
    expect(res.body.data).toMatchObject({ products: [], categories: [], pagination: { total: 0 } });
    expect(mockPrisma.product.findMany).not.toHaveBeenCalled();
  });
});

describe('GET /api/search/suggestions', () => {
  it('offers products, categories and stores', async () => {
    ranked('p1');
    mockPrisma.product.findMany.mockResolvedValue([{ id: 'p1', name: 'Kente cloth', slug: 'kente-cloth' }]);
    mockPrisma.category.findMany.mockResolvedValue([{ id: 'c1', name: 'Kente', slug: 'kente' }]);
    mockPrisma.sellerProfile.findMany.mockResolvedValue([{ id: 's1', businessName: 'Kente House', slug: 'kente-house' }]);
    const res = await request(app).get('/api/search/suggestions?q=kente');
    expect(res.body.data.suggestions.map((s: any) => `${s.type}:${s.slug}`)).toEqual(['product:kente-cloth', 'category:kente', 'store:kente-house']);
    expect(res.headers['cache-control']).toContain('max-age=60');
    expect(mockPrisma.sellerProfile.findMany.mock.calls[0][0].where).toMatchObject({ isActive: true, isPaused: false });
  });

  it('ignores one letter, and a text sent twice no longer breaks it', async () => {
    for (const q of ['k', ['ab', 'cd']]) {
      const res = await request(app).get('/api/search/suggestions').query({ q });
      expect(res.status).toBe(200);
      expect(res.body.data.suggestions).toEqual([]);
    }
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('result cache', () => {
  it('keeps a bounded number of answers', async () => {
    const { cacheService } = await vi.importActual<typeof import('../middleware/cache.middleware.js')>('../middleware/cache.middleware.js');
    cacheService.clear();
    for (let i = 0; i < 2100; i++) cacheService.set(`search:${i}`, i);
    expect(cacheService.stats().size).toBe(2000);
    expect(cacheService.get('search:0')).toBeNull();
    expect(cacheService.get('search:2099')).toBe(2099);
    cacheService.clear();
  });
});

describe('trending searches', () => {
  it('counts only terms that are safe to show others', () => {
    expect(trendTerm('  Kente   CLOTH ')).toBe('kente cloth');
    expect(trendTerm('a')).toBeNull();
    expect(trendTerm('call 024 123 4567')).toBeNull();
    expect(trendTerm('kofi@mail.com')).toBeNull();
    expect(trendTerm('12345')).toBeNull();
    expect(trendTerm('one two three four five six')).toBeNull();
  });

  it('counts a search once per visitor a day, and only its first page', async () => {
    ranked();
    mockPrisma.product.findMany.mockResolvedValue([]);
    await request(app).get('/api/search?q=Kente');
    await request(app).get('/api/search?q=kente%20');
    await request(app).get('/api/search?q=sandals&page=2');
    await new Promise((r) => setImmediate(r));
    expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$executeRaw.mock.calls[0].slice(1)).toEqual(['kente', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)]);
  });

  it('lists the most searched terms that still find products, topped up with liked products', async () => {
    mockPrisma.searchTermDay.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.searchTermDay.groupBy.mockResolvedValue([
      { term: 'kente', _sum: { count: 9 } },
      { term: 'gone item', _sum: { count: 5 } },
    ]);
    mockPrisma.$transaction
      .mockResolvedValueOnce([[], [{ id: 'p1', score: 50 }]])
      .mockResolvedValueOnce([[], []]);
    mockPrisma.product.findMany.mockResolvedValue([{ name: 'Kente', slug: 'kente-1' }, { name: 'Shea Butter', slug: 'shea' }]);

    const res = await request(app).get('/api/search/popular');
    expect(res.status).toBe(200);
    expect(res.body.data.popular).toEqual([{ text: 'kente', slug: 'kente' }, { text: 'Shea Butter', slug: 'shea' }]);
    expect(mockPrisma.searchTermDay.groupBy).toHaveBeenCalledWith(expect.objectContaining({ having: { count: { _sum: { gte: 3 } } } }));
  });
});

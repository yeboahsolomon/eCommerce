/** The public store pages: what shoppers see, following, shown coupons, and the photo limit. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testSeller, testUser, getAuthCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import storeRouter from '../routes/stores.routes.js';
import productRouter from '../routes/products.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { storeService } from '../services/store.service.js';
import { MAX_PRODUCT_IMAGES } from '../utils/validators.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/stores', storeRouter);
app.use('/api/products', productRouter);
app.use(errorHandler);

const store = { id: 's1', businessName: 'Kwame', slug: 'kwame', isPaused: false, userId: 'owner' };

beforeEach(() => {
  resetAllMocks();
  mockPrisma.sellerProfile.findUnique.mockResolvedValue(store);
  mockPrisma.sellerReview.aggregate.mockResolvedValue({ _avg: { rating: null }, _count: { rating: 0 } });
  mockPrisma.coupon.findMany.mockResolvedValue([]);
  mockPrisma.user.findUnique.mockResolvedValue(testUser);
});

describe('GET /api/stores/:slug', () => {
  it('keeps private details out', async () => {
    const res = await request(app).get('/api/stores/kwame');
    expect(res.status).toBe(200);
    const { select, where } = mockPrisma.sellerProfile.findUnique.mock.calls[0][0];
    expect(where.isActive).toBe(true);
    for (const field of ['mobileMoneyNumber', 'idCardNumber', 'idCardImage', 'taxId', 'businessPhone', 'businessEmail', 'businessAddress', 'commissionRate', 'userId']) {
      expect(select).not.toHaveProperty(field);
    }
  });

  it('answers 404 for a store that is missing or closed by an admin', async () => {
    mockPrisma.sellerProfile.findUnique.mockResolvedValue(null);
    expect((await request(app).get('/api/stores/nope')).status).toBe(404);
  });

  it('shows only the coupons the seller chose, without used-up ones or their limits', async () => {
    const coupon = { code: 'A10', discountType: 'percentage', discountValue: 10, minOrderInPesewas: null, maxDiscountInPesewas: null, expiresAt: null };
    mockPrisma.coupon.findMany.mockResolvedValue([
      { ...coupon, usageLimit: 5, usageCount: 4 },
      { ...coupon, code: 'GONE', usageLimit: 5, usageCount: 5 },
    ]);
    const res = await request(app).get('/api/stores/kwame');
    expect(mockPrisma.coupon.findMany.mock.calls[0][0].where).toMatchObject({ sellerId: 's1', showOnStore: true, isActive: true });
    expect(res.body.data.store.coupons).toEqual([coupon]);
  });
});

describe('GET /api/stores', () => {
  beforeEach(() => {
    mockPrisma.sellerProfile.findMany.mockResolvedValue([{ id: 's1' }, { id: 's2' }]);
    mockPrisma.sellerProfile.count.mockResolvedValue(2);
    mockPrisma.sellerReview.groupBy.mockResolvedValue([{ sellerId: 's2', _avg: { rating: 4.5 }, _count: { _all: 2 } }]);
  });

  it('lists open stores that have something to buy, with their rating', async () => {
    const res = await request(app).get('/api/stores?page=-3&limit=abc&sort=drop&search[]=x');
    expect(res.status).toBe(200);
    const { where, skip, take } = mockPrisma.sellerProfile.findMany.mock.calls[0][0];
    expect({ skip, take }).toEqual({ skip: 0, take: 24 });
    expect(where).toMatchObject({ isActive: true, isPaused: false });
    expect(where.products.some).toBeDefined();
    expect(where.OR).toBeUndefined();
    expect(res.body.data.stores.map((s: any) => s.rating.averageRating)).toEqual([0, 4.5]);
  });

  it('lists the followed stores only to a signed-in shopper', async () => {
    expect((await request(app).get('/api/stores?following=true')).status).toBe(401);
    await request(app).get('/api/stores?following=true').set('Cookie', getAuthCookie(testUser));
    expect(mockPrisma.sellerProfile.findMany.mock.calls[0][0].where.followers).toEqual({ some: { userId: testUser.id } });
  });
});

describe('following', () => {
  it('follows once, and not your own store', async () => {
    const follow = () => request(app).put('/api/stores/kwame/follow').set('Cookie', getAuthCookie(testUser));
    expect((await request(app).put('/api/stores/kwame/follow')).status).toBe(401);
    expect((await follow()).status).toBe(200);
    expect(mockPrisma.storeFollow.createMany).toHaveBeenCalledWith({ data: [{ userId: testUser.id, sellerId: 's1' }], skipDuplicates: true });

    mockPrisma.sellerProfile.findUnique.mockResolvedValue({ ...store, userId: testUser.id });
    expect((await follow()).status).toBe(403);
  });

  it('tells followers about a new product and remembers it did', async () => {
    mockPrisma.sellerProfile.findUnique.mockResolvedValue({ ...store, isActive: true });
    mockPrisma.storeFollow.findMany.mockResolvedValue([{ id: 'f1', userId: 'u1' }]);
    await storeService.tellFollowers({ name: 'Kente', slug: 'kente', sellerId: 's1' });
    expect(mockPrisma.notification.createMany.mock.calls[0][0].data).toMatchObject([{ userId: 'u1', linkUrl: '/product/kente' }]);
    expect(mockPrisma.storeFollow.updateMany.mock.calls[0][0].where).toEqual({ id: { in: ['f1'] } });
  });

  it('stays quiet while the store is on a break', async () => {
    mockPrisma.sellerProfile.findUnique.mockResolvedValue({ ...store, isActive: true, isPaused: true });
    await storeService.tellFollowers({ name: 'Kente', slug: 'kente', sellerId: 's1' });
    expect(mockPrisma.storeFollow.findMany).not.toHaveBeenCalled();
  });
});

describe('photos of a product', () => {
  const photos = (n: number) => Array.from({ length: n }, (_, i) => `https://files.test/${i}.jpg`);
  const product = { name: 'Kente cloth', description: 'Hand woven', priceInPesewas: 5000, categoryId: 'cltest00000000category1' };

  beforeEach(() => {
    mockPrisma.user.findUnique.mockResolvedValue(testSeller);
    mockPrisma.product.findUnique.mockResolvedValue(null);
    mockPrisma.product.create.mockResolvedValue({ id: 'p1', ...product, slug: 'kente-cloth', isActive: false });
  });

  it(`accepts ${MAX_PRODUCT_IMAGES} and refuses more, when adding and when editing`, async () => {
    expect(MAX_PRODUCT_IMAGES).toBe(5);
    const send = (method: 'post' | 'put', path: string, images: string[]) =>
      request(app)[method](path).set('Cookie', getAuthCookie(testSeller)).send({ ...product, images });

    expect((await send('post', '/api/products', photos(5))).status).toBe(201);
    expect((await send('post', '/api/products', photos(6))).status).toBe(400);
    expect((await send('put', '/api/products/p1', photos(6))).status).toBe(400);
    expect(mockPrisma.product.create).toHaveBeenCalledTimes(1);
  });
});

describe('a store’s products', () => {
  beforeEach(() => {
    mockPrisma.product.findMany.mockResolvedValue([
      { id: 'p1', priceInPesewas: 100, trackInventory: true, allowBackorder: false, stockQuantity: 3, images: [] },
      { id: 'p2', priceInPesewas: 100, trackInventory: true, allowBackorder: false, stockQuantity: 0, images: [] },
    ]);
    mockPrisma.product.count.mockResolvedValue(2);
    mockPrisma.sellerProfile.findFirst.mockResolvedValue({ id: 's1' });
  });

  it('say whether they are in stock', async () => {
    const res = await request(app).get('/api/products?seller=kwame');
    expect(res.body.data.products.map((p: any) => p.inStock)).toEqual([true, false]);
  });

  it('are empty for an unknown category, and survive huge numbers', async () => {
    mockPrisma.category.findFirst.mockResolvedValue(null);
    const res = await request(app).get('/api/products?seller=kwame&category=nope&page=99999999999999&maxPrice=99999999999999');
    expect(res.status).toBe(200);
    const { where, skip } = mockPrisma.product.findMany.mock.calls[0][0];
    expect(where.categoryId).toBe('non-existent');
    expect(where.priceInPesewas.lte).toBeLessThanOrEqual(2_147_483_647);
    expect(skip).toBeLessThan(2_147_483_647);
  });
});

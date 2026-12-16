/**
 * Admin products moderation and navigation badges.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testSuperAdmin, getAdminCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

import adminRouter from '../routes/admin/index.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/admin', adminRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const product = {
  id: 'clprod000000000000000001',
  name: 'Kente Scarf',
  slug: 'kente-scarf',
  sku: 'KS-1',
  priceInPesewas: 12500,
  stockQuantity: 3,
  lowStockThreshold: 5,
  trackInventory: true,
  isActive: true,
  createdAt: new Date('2026-12-01'),
  category: { name: 'Fashion' },
  seller: { id: 'clseller', businessName: "Kwame's Palace", slug: 'kwames-palace' },
  images: [{ url: 'https://cdn.example/kente.jpg' }],
};

describe('Admin products and badges', () => {
  let app: express.Express;

  beforeEach(() => {
    resetAllMocks();
    app = createApp();
    mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
    (mockPrisma as unknown as { adminLog: { create: ReturnType<typeof vi.fn> } }).adminLog.create.mockResolvedValue({});
  });

  it('requires an admin session', async () => {
    const res = await request(app).get('/api/admin/products');
    expect(res.status).toBe(401);
  });

  it('lists products with seller, image and price in cedis, paginated', async () => {
    mockPrisma.product.findMany.mockResolvedValue([product]);
    mockPrisma.product.count.mockResolvedValue(41);

    const res = await request(app)
      .get('/api/admin/products?page=2&limit=20&search=kente&status=hidden')
      .set('Cookie', getAdminCookie());

    expect(res.status).toBe(200);
    expect(res.body.data.products[0]).toMatchObject({
      name: 'Kente Scarf',
      priceInCedis: 125,
      image: 'https://cdn.example/kente.jpg',
      seller: { businessName: "Kwame's Palace" },
    });
    expect(res.body.data.products[0].images).toBeUndefined();
    expect(res.body.data.pagination).toEqual({ page: 2, limit: 20, total: 41, pages: 3 });

    const args = mockPrisma.product.findMany.mock.calls[0][0];
    expect(args.skip).toBe(20);
    expect(args.where.isActive).toBe(false);
    expect(args.where.OR).toHaveLength(3);
  });

  it('ignores an unknown status filter instead of failing', async () => {
    mockPrisma.product.findMany.mockResolvedValue([]);
    mockPrisma.product.count.mockResolvedValue(0);
    const res = await request(app).get('/api/admin/products?status=drop-table').set('Cookie', getAdminCookie());
    expect(res.status).toBe(200);
    expect(mockPrisma.product.findMany.mock.calls[0][0].where).toEqual({});
  });

  it('hides and restores a product', async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ id: product.id });
    mockPrisma.product.update.mockResolvedValue({ id: product.id, name: product.name, isActive: false });

    const res = await request(app)
      .put(`/api/admin/products/${product.id}/status`)
      .set('Cookie', getAdminCookie())
      .send({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
    expect(mockPrisma.product.update.mock.calls[0][0].data).toEqual({ isActive: false, hiddenByAdmin: true });
  });

  it('rejects a visibility change without a boolean', async () => {
    const res = await request(app)
      .put(`/api/admin/products/${product.id}/status`)
      .set('Cookie', getAdminCookie())
      .send({ isActive: 'no' });
    expect(res.status).toBe(400);
    expect(mockPrisma.product.update).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing product', async () => {
    mockPrisma.product.findUnique.mockResolvedValue(null);
    const res = await request(app)
      .put('/api/admin/products/missing/status')
      .set('Cookie', getAdminCookie())
      .send({ isActive: true });
    expect(res.status).toBe(404);
  });

  it('returns the three navigation badge counts', async () => {
    mockPrisma.sellerApplication.count.mockResolvedValue(4);
    mockPrisma.dispute.count.mockResolvedValue(2);
    mockPrisma.flaggedProduct.count.mockResolvedValue(3);
    mockPrisma.payout.count.mockResolvedValue(1);

    const res = await request(app).get('/api/admin/badges').set('Cookie', getAdminCookie());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ pendingApplications: 4, openDisputes: 5, pendingPayouts: 1 });
  });
});

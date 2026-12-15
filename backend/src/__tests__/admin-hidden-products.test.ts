/** A product hidden by an admin can only be shown again by an admin. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {
  mockPrisma, testProduct, testSeller, testSuperAdmin,
  getAdminCookie, getAuthCookie, resetAllMocks,
} from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import adminRoutes from '../routes/admin.routes.js';
import productRoutes from '../routes/products.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { redisService } from '../services/redis.service.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/admin', adminRoutes);
app.use('/api/products', productRoutes);
app.use(errorHandler);

const own = { ...testProduct, sellerId: testSeller.sellerProfile.id, isActive: false, hiddenByAdmin: false };
const url = `/api/products/${own.id}`;
const sellerUpdate = (body: object) =>
  request(app).put(url).set('Cookie', getAuthCookie(testSeller)).send(body);

beforeEach(() => {
  resetAllMocks();
  vi.restoreAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mockPrisma.user.findUnique.mockResolvedValue(testSeller);
  mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
  mockPrisma.product.update.mockResolvedValue(own);
});

describe('A seller', () => {
  it('cannot show a product an admin has hidden, and nothing else is changed', async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ ...own, hiddenByAdmin: true });
    const res = await sellerUpdate({ isActive: true, stockQuantity: 99, images: [] });
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).toContain('hidden by an admin');
    expect(mockPrisma.product.update).not.toHaveBeenCalled();
    expect(mockPrisma.inventoryLog.create).not.toHaveBeenCalled();
  });

  it('can still edit the hidden product, but not clear the admin flag', async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ ...own, hiddenByAdmin: true });
    const res = await sellerUpdate({ isActive: false, description: 'A corrected description', hiddenByAdmin: false });
    expect(res.status).toBe(200);
    expect(mockPrisma.product.update.mock.calls[0][0].data).toEqual({
      isActive: false, description: 'A corrected description',
    });
  });

  it('can show a product they hid themselves, unless an admin hides it at that moment', async () => {
    mockPrisma.product.findUnique.mockResolvedValue(own);
    expect((await sellerUpdate({ isActive: true })).status).toBe(200);
    expect(mockPrisma.product.update.mock.calls[0][0].where).toEqual({ id: own.id, hiddenByAdmin: false });
  });
});

it.each([false, true])('an admin setting visible=%s updates the flag and the cached store pages', async (isActive) => {
  const del = vi.spyOn(redisService, 'del');
  mockPrisma.product.findUnique.mockResolvedValue({ id: own.id });
  const res = await request(app).put(`/api/admin/products/${own.id}/status`)
    .set('Cookie', getAdminCookie()).send({ isActive });
  expect(res.status).toBe(200);
  expect(mockPrisma.product.update.mock.calls[0][0].data).toEqual({ isActive, hiddenByAdmin: !isActive });
  expect(del).toHaveBeenCalledWith(`products:detail:${own.id}`);
  expect(del).toHaveBeenCalledWith(`products:detail:${own.slug}`);
});

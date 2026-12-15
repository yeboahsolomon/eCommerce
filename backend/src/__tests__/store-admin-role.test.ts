/**
 * A store account never has admin powers, even with the SUPERADMIN role, and
 * the store shows each visitor only the announcements meant for them.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {
  mockPrisma, testAdmin, testProduct, testSeller, testSuperAdmin, testUser,
  getAdminCookie, getAuthCookie, resetAllMocks,
} from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import announcementRoutes from '../routes/announcements.routes.js';
import categoryRoutes from '../routes/categories.routes.js';
import paymentRoutes from '../routes/payments.routes.js';
import productRoutes from '../routes/products.routes.js';
import sellerRoutes from '../routes/seller.routes.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/announcements', announcementRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/products', productRoutes);
app.use('/api/seller', sellerRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

beforeEach(() => {
  resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mockPrisma.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    [testAdmin, testSeller, testUser].find((u) => u.id === where.id) ?? null);
  mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
});

describe('A store account with the SUPERADMIN role', () => {
  it.each([
    ['post', '/api/categories', 401],
    ['put', '/api/categories/c1', 401],
    ['delete', '/api/categories/c1', 401],
    ['put', `/api/products/${testProduct.id}`, 403],
    ['delete', `/api/products/${testProduct.id}`, 403],
    ['post', '/api/seller/approve/s1', 404],
    ['get', '/api/payments/refunds', 404],
  ] as const)('%s %s is refused', async (method, path, status) => {
    const res = await request(app)[method](path).set('Cookie', getAuthCookie(testAdmin)).send({ name: 'Phones' });
    expect(res.status).toBe(status);
    expect(mockPrisma.category.create).not.toHaveBeenCalled();
    expect(mockPrisma.product.update).not.toHaveBeenCalled();
  });

  it('cannot read the refunds of other customers', async () => {
    mockPrisma.order.findFirst.mockResolvedValue(null);
    await request(app).get('/api/payments/refunds/o1').set('Cookie', getAuthCookie(testAdmin));
    expect(mockPrisma.order.findFirst.mock.calls[0][0].where).toEqual({ id: 'o1', userId: testAdmin.id });
  });
});

it('a signed-in admin can create a category, and it is logged', async () => {
  mockPrisma.category.findFirst.mockResolvedValue(null);
  mockPrisma.category.create.mockResolvedValue({ id: 'c1', name: 'Phones' });
  const res = await request(app).post('/api/categories').set('Cookie', getAdminCookie()).send({ name: 'Phones' });
  expect(res.status).toBe(201);
  expect(mockPrisma.adminLog.create.mock.calls[0][0].data).toMatchObject({ action: 'CREATE_CATEGORY', targetId: 'c1' });
});

describe('Store announcements', () => {
  it.each([
    ['a guest', null, 'BUYERS'],
    ['a buyer', testUser, 'BUYERS'],
    ['a seller', testSeller, 'SELLERS'],
  ])('are chosen for %s, live ones only', async (_who, user, group) => {
    mockPrisma.announcement.findMany.mockResolvedValue([{ id: 'a1', title: 'Hi', content: 'Sale' }]);
    const req = request(app).get('/api/announcements');
    const res = await (user ? req.set('Cookie', getAuthCookie(user)) : req);
    expect(res.body.data).toEqual([{ id: 'a1', title: 'Hi', message: 'Sale' }]);
    expect(mockPrisma.announcement.findMany.mock.calls[0][0].where).toMatchObject({
      isActive: true,
      targetRole: { in: ['ALL', group] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: expect.any(Date) } }],
    });
  });
});

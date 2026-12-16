/**
 * Order disputes and product reports (buyer side), their admin handling,
 * the transactions pages, and suspending a seller through their user account.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testUser, testSuperAdmin, getAuthCookie, getAdminCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import adminRouter from '../routes/admin/index.js';
import ordersRouter from '../routes/orders.routes.js';
import productsRouter from '../routes/products.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/admin', adminRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/products', productsRouter);
app.use(errorHandler);

const body = { sellerOrderId: 'so1', reason: 'Item not received', description: 'It has been three weeks.' };
const openDispute = (data: object = body) =>
  request(app).post('/api/orders/o1/disputes').set('Cookie', getAuthCookie(testUser)).send(data);
const report = () =>
  request(app).post('/api/products/p1/report').set('Cookie', getAuthCookie(testUser)).send({ reason: 'Counterfeit' });

const sellerOrder = (order: object = {}) => ({
  sellerId: 's1',
  seller: { userId: 'sellerUser' },
  order: { orderNumber: 'GH-1', status: 'DELIVERED', payment: { status: 'SUCCESS' }, ...order },
});

beforeEach(() => {
  resetAllMocks();
  Object.assign(mockPrisma, { $queryRaw: vi.fn().mockResolvedValue([]) });
  mockPrisma.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg as Promise<unknown>[]));
  mockPrisma.user.findUnique.mockResolvedValue(testUser);
  mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
  mockPrisma.adminLog.create.mockResolvedValue({});
});

describe('Reporting a problem with an order', () => {
  it('needs a signed-in buyer', async () => {
    expect((await request(app).post('/api/orders/o1/disputes').send(body)).status).toBe(401);
  });

  it("only looks at the buyer's own orders", async () => {
    mockPrisma.sellerOrder.findFirst.mockResolvedValue(null);
    expect((await openDispute()).status).toBe(404);
    expect(mockPrisma.sellerOrder.findFirst.mock.calls[0][0].where).toEqual({
      id: 'so1', orderId: 'o1', order: { userId: testUser.id },
    });
    expect(mockPrisma.dispute.create).not.toHaveBeenCalled();
  });

  it('opens a dispute and tells the seller', async () => {
    mockPrisma.sellerOrder.findFirst.mockResolvedValue(sellerOrder());
    mockPrisma.dispute.findFirst.mockResolvedValue(null);
    mockPrisma.dispute.create.mockResolvedValue({ id: 'd1' });
    expect((await openDispute()).status).toBe(201);
    expect(mockPrisma.dispute.create.mock.calls[0][0].data).toEqual({
      orderId: 'o1', userId: testUser.id, sellerId: 's1', reason: body.reason, description: body.description,
    });
    expect(mockPrisma.notification.create.mock.calls[0][0].data.userId).toBe('sellerUser');
  });

  it.each([
    ['an unpaid order', { status: 'PAYMENT_PENDING', payment: { status: 'PENDING' } }, 400],
    ['an order cancelled before payment', { status: 'CANCELLED', payment: { status: 'CANCELLED' } }, 400],
    ['an order cancelled after payment', { status: 'CANCELLED', payment: { status: 'REFUNDED' } }, 201],
  ])('%s', async (_name, order, status) => {
    mockPrisma.sellerOrder.findFirst.mockResolvedValue(sellerOrder(order));
    mockPrisma.dispute.findFirst.mockResolvedValue(null);
    mockPrisma.dispute.create.mockResolvedValue({ id: 'd1' });
    expect((await openDispute()).status).toBe(status);
  });

  it('refuses a second dispute while one is open', async () => {
    mockPrisma.sellerOrder.findFirst.mockResolvedValue(sellerOrder());
    mockPrisma.dispute.findFirst.mockResolvedValue({ id: 'd0' });
    expect((await openDispute()).status).toBe(409);
    expect(mockPrisma.dispute.create).not.toHaveBeenCalled();
  });

  it('tells the buyer and the seller when an admin settles it, but only once', async () => {
    const row = {
      id: 'd1', orderId: 'o1', userId: testUser.id, reason: 'Damaged', status: 'RESOLVED_CUSTOMER',
      order: { orderNumber: 'GH-1' }, seller: { userId: 'sellerUser' },
    };
    mockPrisma.dispute.findUnique.mockResolvedValue(row);
    const settle = () => request(app).put('/api/admin/disputes/d1/status')
      .set('Cookie', getAdminCookie()).send({ status: 'RESOLVED_CUSTOMER' });

    mockPrisma.dispute.updateMany.mockResolvedValue({ count: 1 });
    expect((await settle()).status).toBe(200);
    mockPrisma.dispute.updateMany.mockResolvedValue({ count: 0 });
    expect((await settle()).status).toBe(200);

    expect(mockPrisma.notification.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.notification.createMany.mock.calls[0][0].data.map((n: { userId: string }) => n.userId))
      .toEqual([testUser.id, 'sellerUser']);
  });
});

describe('Reporting a product', () => {
  it('saves the report once per shopper', async () => {
    mockPrisma.product.findFirst.mockResolvedValue({ id: 'p1' });
    mockPrisma.flaggedProduct.findFirst.mockResolvedValue(null);
    expect((await report()).status).toBe(201);
    mockPrisma.flaggedProduct.findFirst.mockResolvedValue({ id: 'f1' });
    expect((await report()).status).toBe(409);
    expect(mockPrisma.flaggedProduct.create).toHaveBeenCalledTimes(1);
  });

  it("can't report a product that isn't in the store", async () => {
    mockPrisma.product.findFirst.mockResolvedValue(null);
    expect((await report()).status).toBe(404);
  });
});

describe('Admin pages', () => {
  const get = (path: string) => request(app).get(`/api/admin${path}`).set('Cookie', getAdminCookie());

  it('pages through transactions', async () => {
    mockPrisma.payment.findMany.mockResolvedValue([]);
    mockPrisma.payment.count.mockResolvedValue(130);
    const res = await get('/transactions?page=3&limit=50');
    expect(res.body.data.pagination).toEqual({ page: 3, limit: 50, total: 130, pages: 3 });
    expect(mockPrisma.payment.findMany.mock.calls[0][0]).toMatchObject({ skip: 100, take: 50 });
  });

  it('counts money received without what was refunded', async () => {
    const group = (status: string, sum: number) => ({ status, _count: { _all: 1 }, _sum: { amountInPesewas: sum } });
    mockPrisma.payment.groupBy.mockResolvedValue([
      group('SUCCESS', 1000), group('PARTIALLY_REFUNDED', 500), group('REFUNDED', 700), group('PENDING', 30), group('PROCESSING', 20),
    ]);
    mockPrisma.refund.aggregate.mockResolvedValue({ _sum: { amountInPesewas: 200 } });
    const { data } = (await get('/transactions/summary')).body;
    expect(data).toMatchObject({ receivedInPesewas: 1300, awaitingPaymentInPesewas: 50 });
  });

  it.each(['/transactions/nope', '/orders/nope'])('answers 404 for %s', async (path) => {
    mockPrisma.payment.findUnique.mockResolvedValue(null);
    mockPrisma.order.findUnique.mockResolvedValue(null);
    expect((await get(path)).status).toBe(404);
  });

  it("closes the store when its owner's account is suspended", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...testUser, role: 'SELLER' });
    mockPrisma.user.update.mockResolvedValue({ id: 'u1', email: 'a@b.c', status: 'SUSPENDED' });
    mockPrisma.sellerProfile.updateMany.mockResolvedValue({ count: 1 });
    const res = await request(app).put('/api/admin/users/u1/status')
      .set('Cookie', getAdminCookie()).send({ status: 'SUSPENDED' });
    expect(res.status).toBe(200);
    expect(mockPrisma.sellerProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1' }, data: { isActive: false } });
  });
});

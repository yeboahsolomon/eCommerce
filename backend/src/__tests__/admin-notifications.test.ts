/** The admin bell: what happened, what is waiting, and what this admin has read. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testAdmin, testSuperAdmin, getAdminCookie, getAuthCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import adminRouter from '../routes/admin/index.js';
import { errorHandler } from '../middleware/error.middleware.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/admin', adminRouter);
app.use(errorHandler);

const call = (method: 'get' | 'put', path: string, body?: object) =>
  request(app)[method](`/api/admin/notifications${path}`).set('Cookie', getAdminCookie()).send(body);
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
const order = (id: string, createdAt: Date, internalRiskFlag = false) => ({
  id, orderNumber: `GH-${id}`, totalInPesewas: 150050, shippingFullName: 'Ama Mensah', internalRiskFlag, createdAt,
});
const sources = ['order', 'sellerApplication', 'payout', 'dispute', 'flaggedProduct', 'payment'] as const;

beforeEach(() => {
  resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
  mockPrisma.adminNotificationRead.findMany.mockResolvedValue([]);
  for (const name of sources) {
    mockPrisma[name].findMany.mockResolvedValue([]);
    mockPrisma[name].count.mockResolvedValue(0);
  }
  Object.assign(mockPrisma, { $queryRaw: vi.fn().mockResolvedValue([{ out: 0, low: 0 }]) });
});

describe('The notification list', () => {
  it('mixes every kind of event, newest first, each with its own link', async () => {
    mockPrisma.order.findMany.mockResolvedValue([order('o1', hoursAgo(3))]);
    mockPrisma.payout.findMany.mockResolvedValue([
      { id: 'p1', amount: 20000, createdAt: hoursAgo(1), seller: { businessName: 'Kente Hub' } },
    ]);
    mockPrisma.payment.findMany.mockResolvedValue([
      { id: 'x1', amountInPesewas: 5000, updatedAt: hoursAgo(2), order: { orderNumber: 'GH-9' } },
    ]);
    const { activity } = (await call('get', '')).body.data;
    expect(activity.map((n: { key: string }) => n.key)).toEqual(['payout:p1', 'payment:x1', 'order:o1']);
    expect(activity[2]).toMatchObject({
      message: '#GH-o1 from Ama Mensah, ₵1,500.50', link: '/admin/orders?search=GH-o1', read: false,
    });
  });

  it('knows what was read one by one, and what came before "mark all as read"', async () => {
    mockPrisma.adminNotificationRead.findMany.mockResolvedValue([
      { key: 'all', readAt: hoursAgo(5) }, { key: 'order:b', readAt: hoursAgo(1) },
    ]);
    mockPrisma.order.findMany.mockResolvedValue([order('a', hoursAgo(1)), order('b', hoursAgo(2)), order('c', hoursAgo(6))]);
    const { activity } = (await call('get', '')).body.data;
    expect(activity.map((n: { read: boolean }) => n.read)).toEqual([false, true, true]);
  });

  it('lists only the work that is really waiting', async () => {
    Object.assign(mockPrisma, { $queryRaw: vi.fn().mockResolvedValue([{ out: 1, low: 4 }]) });
    const { actions } = (await call('get', '')).body.data;
    expect(actions.map((a: { id: string; message: string }) => [a.id, a.message])).toEqual([
      ['out-of-stock', '1 product in the store with no stock left'], ['low-stock', '4 products running low'],
    ]);
  });
});

it('counts unread events after "mark all as read", leaving out those read since', async () => {
  const allReadAt = hoursAgo(5);
  mockPrisma.adminNotificationRead.findMany.mockResolvedValue([
    { key: 'all', readAt: allReadAt }, { key: 'order:b', readAt: hoursAgo(1) },
  ]);
  mockPrisma.order.count.mockResolvedValue(2);
  mockPrisma.dispute.count.mockResolvedValue(1);
  expect((await call('get', '/unread-count')).body.data).toEqual({ count: 3 });
  expect(mockPrisma.order.count).toHaveBeenCalledWith({ where: { createdAt: { gt: allReadAt }, id: { notIn: ['b'] } } });
  expect(mockPrisma.dispute.count.mock.calls[0][0].where.id).toEqual({ notIn: [] });
});

describe('Marking as read', () => {
  it('marks one, for this admin only', async () => {
    expect((await call('put', '/read', { key: 'order:abc1' })).status).toBe(200);
    expect(mockPrisma.adminNotificationRead.upsert.mock.calls[0][0].where)
      .toEqual({ adminId_key: { adminId: testSuperAdmin.id, key: 'order:abc1' } });
  });

  it('marks all up to the list the admin saw, never into the future', async () => {
    const seen = hoursAgo(1);
    await call('put', '/read-all', { upTo: seen.toISOString() });
    expect(mockPrisma.adminNotificationRead.upsert.mock.calls[0][0].update.readAt).toEqual(seen);
    await call('put', '/read-all', { upTo: '2099-01-01' });
    expect(mockPrisma.adminNotificationRead.upsert.mock.calls[1][0].update.readAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it.each([
    ['/read', { key: 'all' }], ['/read', { key: 'user:1' }], ['/read', {}], ['/read-all', { upTo: 'soon' }], ['/read-all', {}],
  ])('%s refuses %o', async (path, body) => {
    expect((await call('put', path, body)).status).toBe(400);
    expect(mockPrisma.adminNotificationRead.upsert).not.toHaveBeenCalled();
  });
});

it('is closed to store accounts', async () => {
  const res = await request(app).get('/api/admin/notifications').set('Cookie', getAuthCookie(testAdmin));
  expect(res.status).toBe(401);
});

it('can list only the orders flagged for review', async () => {
  await request(app).get('/api/admin/orders?status=FLAGGED').set('Cookie', getAdminCookie());
  expect(mockPrisma.order.findMany.mock.calls[0][0].where).toMatchObject({ internalRiskFlag: true });
});

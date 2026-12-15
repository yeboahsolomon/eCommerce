/**
 * Admin sessions, password and email changes, and input checks, through the
 * real admin router.
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { mockPrisma, testAdminSession, testSuperAdmin, getAdminCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import adminRouter from '../routes/admin/index.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

const PASSWORD = 'correct horse battery';
let passwordHash: string;
let app: express.Express;

const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object) =>
  request(app)[method](`/api/admin${path}`).set('Cookie', getAdminCookie()).send(body);
const text = (res: request.Response) => JSON.stringify(res.body);

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 4);
});

beforeEach(() => {
  resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mockPrisma.superAdmin.findUnique.mockResolvedValue({ ...testSuperAdmin, passwordHash, lockedUntil: null });
  mockPrisma.superAdmin.update.mockResolvedValue({ ...testSuperAdmin, failedLoginAttempts: 1 });
  mockPrisma.superAdmin.updateMany.mockResolvedValue({ count: 1 });
  mockPrisma.$transaction.mockImplementation(async (work: unknown) =>
    typeof work === 'function' ? work(mockPrisma) : Promise.all(work as Promise<unknown>[]));
  app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/admin', adminRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
});

describe('Admin sessions', () => {
  it.each([
    ['was signed out', { status: 'TERMINATED' }],
    ['has expired', { expiresAt: new Date('2020-01-01') }],
    ['belongs to another admin', { adminId: 'someone-else' }],
  ])('refuses a valid token whose session %s', async (_name, change) => {
    mockPrisma.adminSession.findUnique.mockResolvedValue({ ...testAdminSession, ...change });
    const res = await call('get', '/auth/me');
    expect(res.status).toBe(401);
    // Cleared, or the frontend would bounce between /admin and /admin/login.
    expect(String(res.headers['set-cookie'])).toMatch(/admin_token=;/);
  });

  it('ends the session on the server at sign-out', async () => {
    expect((await call('post', '/auth/logout')).status).toBe(200);
    expect(mockPrisma.adminSession.updateMany).toHaveBeenCalledWith({
      where: { id: testAdminSession.id, adminId: testSuperAdmin.id, status: 'ACTIVE' },
      data: { status: 'TERMINATED' },
    });
  });

  it('can sign out every other session but keeps this one', async () => {
    expect((await call('delete', '/auth/sessions')).status).toBe(200);
    expect(mockPrisma.adminSession.updateMany.mock.calls.at(-1)![0].where).toEqual({
      adminId: testSuperAdmin.id, status: 'ACTIVE', id: { not: testAdminSession.id },
    });
  });
});

describe('Admin password step', () => {
  const login = (password: string) =>
    request(app).post('/api/admin/auth/login').send({ email: testSuperAdmin.email, password });

  it('answers the same for unknown, locked, inactive and wrong-password accounts', async () => {
    const account = { ...testSuperAdmin, passwordHash, lockedUntil: null };
    const answers: request.Response[] = [];
    for (const [found, password] of [
      [null, PASSWORD],
      [{ ...account, lockedUntil: new Date(Date.now() + 60_000) }, PASSWORD],
      [{ ...account, isActive: false }, PASSWORD],
      [account, 'wrong password'],
    ] as const) {
      mockPrisma.superAdmin.findUnique.mockResolvedValue(found);
      answers.push(await login(password));
    }
    expect(answers.map((a) => a.status)).toEqual([401, 401, 401, 401]);
    expect(new Set(answers.map(text)).size).toBe(1);
    expect(answers.every((a) => !String(a.headers['set-cookie'] ?? '').includes('admin_2fa='))).toBe(true);
  });
});

describe('Changing the admin password', () => {
  const change = (currentPassword: string, newPassword: string) =>
    call('post', '/auth/change-password', { currentPassword, newPassword });

  it('needs the current password', async () => {
    expect((await change('nope', 'a brand new password')).status).toBe(400);
  });

  it('refuses short passwords', async () => {
    expect((await change(PASSWORD, 'short')).status).toBe(400);
  });

  it('signs out the other sessions', async () => {
    expect((await change(PASSWORD, 'a brand new password')).status).toBe(200);
    const ended = mockPrisma.adminSession.updateMany.mock.calls.map(([args]) => args);
    expect(ended).toContainEqual({
      where: { adminId: testSuperAdmin.id, status: 'ACTIVE', id: { not: testAdminSession.id } },
      data: { status: 'TERMINATED' },
    });
  });
});

describe('Admin profile', () => {
  it('changes the sign-in email only with the password', async () => {
    const body = { name: 'Admin', email: 'new@test.com' };
    expect((await call('put', '/settings/profile', body)).status).toBe(400);
    expect((await call('put', '/settings/profile', { ...body, currentPassword: 'nope' })).status).toBe(400);
    expect(mockPrisma.superAdmin.update.mock.calls.some(([args]) => args.data.email)).toBe(false);

    expect((await call('put', '/settings/profile', { ...body, currentPassword: PASSWORD })).status).toBe(200);
  });
});

describe('Input checks', () => {
  it.each([
    ['put', '/disputes/d1/status', { status: 'Resolved' }],
    ['put', '/disputes/flagged-products/f1/status', { status: 'Removed' }],
    ['put', '/settings/config', { commissionRate: 80 }],
    ['put', '/users/u1/status', { status: 'ADMIN' }],
    ['put', '/sellers/s1/commission-rate', { commissionRate: '5' }],
    ['put', '/orders/o1/status', { status: 'LOST' }],
    ['put', '/inventory/p1', { stockQuantity: -1 }],
    ['post', '/announcements', { title: '', message: 'Hi' }],
    ['post', '/coupons', { code: 'BIG', discountType: 'percentage', discountValue: 150 }],
    ['post', '/coupons', {
      code: 'LATE', discountType: 'percentage', discountValue: 10,
      startsAt: '2027-02-01T00:00:00.000Z', expiresAt: '2027-01-01T00:00:00.000Z',
    }],
  ] as const)('%s %s refuses %o', async (method, path, body) => {
    expect((await call(method, path, body)).status).toBe(400);
  });

  it('survives odd list parameters', async () => {
    mockPrisma.user.findMany.mockResolvedValue([]);
    mockPrisma.user.count.mockResolvedValue(0);
    const res = await call('get', '/users?page=-3&limit=999999&search[]=x&role=KING');
    expect(res.status).toBe(200);
    expect(mockPrisma.user.findMany.mock.calls[0][0]).toMatchObject({ where: {}, skip: 0, take: 100 });
  });
});

describe('Moderation and stock', () => {
  it('hides the product when a report is acted on', async () => {
    mockPrisma.flaggedProduct.update.mockResolvedValue({ id: 'f1', productId: 'p1', status: 'ACTION_TAKEN' });
    mockPrisma.product.update.mockResolvedValue({ id: 'p1', slug: 'kente', sku: null });
    expect((await call('put', '/disputes/flagged-products/f1/status', { status: 'ACTION_TAKEN' })).status).toBe(200);
    expect(mockPrisma.product.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'p1' }, data: { isActive: false, hiddenByAdmin: true },
    }));
  });

  it('records which admin changed the stock', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ name: 'Kente', stockQuantity: 4 }]);
    Object.assign(mockPrisma, { $queryRaw: queryRaw });
    const res = await call('put', '/inventory/p1', { stockQuantity: 10 });
    expect(res.status).toBe(200);
    expect(mockPrisma.inventoryLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'RESTOCK', quantityChange: 6, userId: testSuperAdmin.id,
    });
  });

  it('never returns a full Ghana Card number', async () => {
    const application = {
      id: 'a1', status: 'REVIEWING', storeName: 'Shop', ghanaCardNumber: 'GHA-123456789-0',
      user: { email: 'x@test.com', firstName: 'X' },
    };
    mockPrisma.sellerApplication.findUnique.mockResolvedValue(application);
    mockPrisma.sellerApplication.update.mockResolvedValue(application);
    const res = await call('post', '/seller-applications/a1/reject', { reason: 'The document is unreadable' });
    expect(res.status).toBe(200);
    expect(text(res)).toContain('GHA-12345****-0');
    expect(text(res)).not.toContain('123456789');
  });
});

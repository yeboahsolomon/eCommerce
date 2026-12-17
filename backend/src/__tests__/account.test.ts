/** Data export and account deletion. */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testUser, getAuthCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
vi.mock('../middleware/rate-limit.middleware.js', async (original) => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return { ...(await original<object>()), loginLimiter: pass, exportLimiter: pass };
});

import userRouter from '../routes/user.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { emailService } from '../services/email.service.js';
import { hashPassword } from '../utils/helpers.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/user', userRouter);
app.use(errorHandler);

const PASSWORD = 'Secret123!';
let hash: string;
const sendDirect = vi.spyOn(emailService, 'sendDirect');

const signedInAs = (overrides: object = {}) => {
  const user = { ...testUser, password: hash, sellerProfile: null, sellerApplications: [], reviews: [], ...overrides };
  mockPrisma.user.findUnique.mockResolvedValue(user);
  mockPrisma.user.findUniqueOrThrow.mockResolvedValue(user);
};
const remove = (body: object) => request(app).post('/api/user/delete').set('Cookie', getAuthCookie(testUser)).send(body);

beforeAll(async () => {
  hash = await hashPassword(PASSWORD);
});

beforeEach(() => {
  resetAllMocks();
  sendDirect.mockReset().mockResolvedValue(undefined as never);
  mockPrisma.$transaction.mockImplementation(async (run: (tx: unknown) => unknown) => run(mockPrisma));
  for (const model of ['order', 'returnRequest', 'dispute'] as const) mockPrisma[model].count.mockResolvedValue(0);
  mockPrisma.sellerProfile.findUnique.mockResolvedValue(null);
  signedInAs();
});

describe('POST /api/user/delete', () => {
  it('refuses a wrong password without signing the person out', async () => {
    const res = await remove({ password: 'nope' });
    expect(res.status).toBe(400);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses while an order is not finished, and changes nothing', async () => {
    mockPrisma.order.count.mockResolvedValue(1);
    const res = await remove({ password: PASSWORD });
    expect(res.status).toBe(409);
    expect(mockPrisma.address.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
    expect(sendDirect).not.toHaveBeenCalled();
  });

  it('refuses admin accounts', async () => {
    signedInAs({ role: 'SUPERADMIN' });
    expect((await remove({ password: PASSWORD })).status).toBe(409);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it('asks for Google when the account has no password', async () => {
    signedInAs({ password: 'f'.repeat(32) });
    expect((await remove({ password: 'f'.repeat(32) })).status).toBe(400);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it('removes personal details, keeps the orders and signs out', async () => {
    const res = await remove({ password: PASSWORD });
    expect(res.status).toBe(200);
    expect(mockPrisma.address.deleteMany).toHaveBeenCalledWith({ where: { userId: testUser.id } });
    expect(mockPrisma.order.updateMany.mock.calls[0][0].data).toMatchObject({ customerEmail: '', shippingPhone: '' });
    expect(mockPrisma.order.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.user.update.mock.calls[0][0].data).toMatchObject({
      email: `deleted-${testUser.id}@deleted.invalid`, phone: null, status: 'DEACTIVATED',
    });
    expect(res.headers['set-cookie']).toBeDefined();
    expect(sendDirect).toHaveBeenCalledOnce();
  });
});

describe('GET /api/user/export', () => {
  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/user/export')).status).toBe(401);
  });

  it('never reads the password, and is not cached', async () => {
    const res = await request(app).get('/api/user/export').set('Cookie', getAuthCookie(testUser));
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const select = mockPrisma.user.findUnique.mock.calls.map(([q]) => q.select).find((s) => s?.lastLoginAt);
    expect(select).toBeDefined();
    expect(select).not.toHaveProperty('password');
  });
});

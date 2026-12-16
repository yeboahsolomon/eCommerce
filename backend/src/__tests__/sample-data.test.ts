/** Loading the sample data once, and the super admin removing it. */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { mockPrisma, testSuperAdmin, getAdminCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import adminRouter from '../routes/admin/index.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { loadSampleData, type SampleData } from '../services/sample-data.service.js';

const PASSWORD = 'correct horse battery';
let passwordHash: string;

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/admin', adminRouter);
app.use(errorHandler);

const remove = (body: object) =>
  request(app).post('/api/admin/settings/sample-data/remove').set('Cookie', getAdminCookie()).send(body);

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 4);
});

beforeEach(() => {
  resetAllMocks();
  Object.assign(mockPrisma, { $executeRaw: vi.fn().mockResolvedValue(0) });
  mockPrisma.$transaction.mockImplementation(async (run: (tx: unknown) => unknown) => run(mockPrisma));
  mockPrisma.superAdmin.findUnique.mockResolvedValue({ ...testSuperAdmin, passwordHash, lockedUntil: null });
  for (const model of ['sellerOrder', 'returnRequest', 'dispute', 'payout', 'order'] as const) mockPrisma[model].count.mockResolvedValue(0);
  for (const model of ['user', 'product', 'coupon', 'category'] as const) mockPrisma[model].deleteMany.mockResolvedValue({ count: 0 });
  mockPrisma.user.findMany.mockResolvedValue([]);
  mockPrisma.product.findMany.mockResolvedValue([
    { id: 'unsold', _count: { orderItems: 0 } },
    { id: 'sold', _count: { orderItems: 2 } },
  ]);
});

describe('POST /api/admin/settings/sample-data/remove', () => {
  it('needs a signed-in super admin', async () => {
    const res = await request(app).post('/api/admin/settings/sample-data/remove').send({ password: PASSWORD });
    expect(res.status).toBe(401);
    expect(mockPrisma.product.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses a wrong password', async () => {
    expect((await remove({ password: 'nope' })).status).toBe(400);
    expect(mockPrisma.product.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses while customers still have orders with sample products', async () => {
    mockPrisma.sellerOrder.count.mockResolvedValueOnce(1);
    expect((await remove({ password: PASSWORD })).status).toBe(409);
    expect(mockPrisma.product.deleteMany).not.toHaveBeenCalled();
  });

  it('deletes what was never sold, hides what was, and keeps categories unless asked', async () => {
    const res = await remove({ password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ products: 1, hiddenProducts: 1 });
    expect(mockPrisma.product.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['unsold'] } } });
    expect(mockPrisma.product.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: { in: ['sold'] } }, data: { isActive: false } });
    expect(mockPrisma.user.deleteMany.mock.calls[0][0].where.isSample).toBe(true);
    expect(mockPrisma.category.deleteMany).not.toHaveBeenCalled();
    // So the next deploy doesn't put it back
    expect(mockPrisma.platformSettings.upsert.mock.calls[0][0].update.sampleDataLoadedAt).toBeInstanceOf(Date);
  });
});

describe('loadSampleData', () => {
  it('does nothing when it ran before', async () => {
    mockPrisma.platformSettings.findUnique.mockResolvedValue({ sampleDataLoadedAt: new Date() });
    expect(await loadSampleData({} as SampleData)).toEqual({ loaded: false });
    expect(mockPrisma.product.createMany).not.toHaveBeenCalled();
  });
});

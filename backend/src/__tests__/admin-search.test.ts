/** The search box in the admin's top bar. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testSuperAdmin, getAdminCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import adminRouter from '../routes/admin/index.js';

const app = express();
app.use(cookieParser());
app.use('/api/admin', adminRouter);

const search = (q: string) => request(app).get('/api/admin/search').query({ q }).set('Cookie', getAdminCookie());

describe('GET /api/admin/search', () => {
  beforeEach(() => {
    resetAllMocks();
    mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
    for (const model of ['order', 'sellerProfile', 'product', 'user'] as const) {
      mockPrisma[model].findMany.mockResolvedValue([]);
    }
  });

  it('requires an admin session', async () => {
    expect((await request(app).get('/api/admin/search?q=ama')).status).toBe(401);
  });

  it('asks the database nothing for a single character', async () => {
    const res = await search('a');
    expect(res.body.data).toEqual({ orders: [], sellers: [], products: [], users: [] });
    expect(mockPrisma.order.findMany).not.toHaveBeenCalled();
  });

  it.each(['0241234567', '+233 24 123 4567', '233241234567'])('finds a phone number however it is written: %s', async (q) => {
    await search(q);
    expect(mockPrisma.user.findMany.mock.calls[0][0].where.OR).toContainEqual({ phone: { contains: '241234567' } });
  });

  it('accepts an order number copied with its #', async () => {
    await search('#GH-20261216-ABC123');
    const [{ where }] = mockPrisma.order.findMany.mock.calls[0];
    expect(where.OR[0].AND[0].OR[0]).toEqual({ orderNumber: { contains: 'GH-20261216-ABC123', mode: 'insensitive' } });
  });
});

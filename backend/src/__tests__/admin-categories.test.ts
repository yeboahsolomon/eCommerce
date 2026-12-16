/** Category management in the admin dashboard. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testSuperAdmin, getAdminCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import adminRouter from '../routes/admin/index.js';
import { errorHandler } from '../middleware/error.middleware.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/admin', adminRouter);
app.use(errorHandler);

const call = (method: 'post' | 'put' | 'delete', path = '', body: object = {}) =>
  request(app)[method](`/api/admin/categories${path}`).set('Cookie', getAdminCookie()).send(body);

const MAIN = 'cltest000000000000main01';
const SUB = 'cltest0000000000000sub01';

describe('Admin categories', () => {
  beforeEach(() => {
    resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
    mockPrisma.category.findFirst.mockResolvedValue(null);
    mockPrisma.category.aggregate = vi.fn().mockResolvedValue({ _max: { sortOrder: 4 } });
    mockPrisma.category.count.mockResolvedValue(0);
    mockPrisma.category.create.mockImplementation(async ({ data }: any) => ({ id: 'c1', ...data }));
    mockPrisma.category.update.mockImplementation(async ({ data }: any) => ({ id: MAIN, name: 'Phones', ...data }));
    mockPrisma.$transaction.mockImplementation(async (work: any) => (typeof work === 'function' ? work(mockPrisma) : work));
    mockPrisma.category.findUnique.mockImplementation(async ({ where }: any) =>
      ({
        [MAIN]: { id: MAIN, name: 'Phones', slug: 'phones', parentId: null },
        [SUB]: { id: SUB, name: 'Cases', slug: 'cases', parentId: MAIN },
      })[where.id as string] ?? null);
  });

  it('adds a category at the end and logs it', async () => {
    const res = await call('post', '', { name: '  Toys & Games ' });
    expect(res.status).toBe(201);
    expect(mockPrisma.category.create.mock.calls[0][0].data).toMatchObject({ name: 'Toys & Games', slug: 'toys-games', sortOrder: 5, isActive: true });
    expect(mockPrisma.adminLog.create.mock.calls[0][0].data).toMatchObject({ action: 'CREATE_CATEGORY', targetId: 'c1' });
  });

  it('refuses a name that is taken', async () => {
    mockPrisma.category.findFirst.mockResolvedValue({ id: 'x' });
    expect((await call('post', '', { name: 'phones' })).status).toBe(409);
  });

  it('keeps categories two levels deep', async () => {
    expect((await call('post', '', { name: 'Leather cases', parentId: SUB })).status).toBe(400);
    expect((await call('put', `/${MAIN}`, { parentId: MAIN })).status).toBe(400);
    mockPrisma.category.count.mockResolvedValue(1); // has subcategories
    expect((await call('put', `/${MAIN}`, { parentId: 'cltest000000000000other1' })).status).toBe(400);
    expect(mockPrisma.category.create).not.toHaveBeenCalled();
    expect(mockPrisma.category.update).not.toHaveBeenCalled();
  });

  it('requires an admin session', async () => {
    const res = await request(app).post('/api/admin/categories').send({ name: 'Phones' });
    expect(res.status).toBe(401);
    expect(mockPrisma.category.create).not.toHaveBeenCalled();
  });

  it('keeps the web address when a category is renamed', async () => {
    expect((await call('put', `/${MAIN}`, { name: 'Mobile phones' })).status).toBe(200);
    expect(mockPrisma.category.update.mock.calls[0][0].data).toEqual({ name: 'Mobile phones' });
  });

  it('deletes a category with products only after they are moved', async () => {
    const withProducts = { name: 'Phones', _count: { products: 3, children: 0 } };
    mockPrisma.category.findUnique.mockImplementation(async ({ where }: any) =>
      where.id === MAIN ? withProducts : where.id === SUB ? { id: SUB } : null);

    expect((await call('delete', `/${MAIN}`)).status).toBe(400);
    expect((await call('delete', `/${MAIN}`, { moveProductsTo: MAIN })).status).toBe(400);
    expect(mockPrisma.category.delete).not.toHaveBeenCalled();

    expect((await call('delete', `/${MAIN}`, { moveProductsTo: SUB })).status).toBe(200);
    expect(mockPrisma.product.updateMany).toHaveBeenCalledWith({ where: { categoryId: MAIN }, data: { categoryId: SUB } });
    expect(mockPrisma.category.delete).toHaveBeenCalledWith({ where: { id: MAIN } });
  });

  it('will not delete a category that has subcategories', async () => {
    mockPrisma.category.findUnique.mockResolvedValue({ name: 'Phones', _count: { products: 0, children: 1 } });
    expect((await call('delete', `/${MAIN}`)).status).toBe(400);
    expect(mockPrisma.category.delete).not.toHaveBeenCalled();
  });
});

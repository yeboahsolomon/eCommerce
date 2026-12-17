/**
 * Customer reviews: who may write one, photos, ratings, reports, store
 * ratings and the admin's moderation.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { mockPrisma, testUser, testSuperAdmin, getAdminCookie, getAuthCookie, resetAllMocks } from './test-helpers.js';

const { deleteFile, uploadProcessedImage } = vi.hoisted(() => ({ deleteFile: vi.fn(), uploadProcessedImage: vi.fn() }));
vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
vi.mock('../services/r2.service.js', () => ({ r2Service: { deleteFile, uploadProcessedImage } }));

import { config } from '../config/env.js';
import adminRouter from '../routes/admin/index.js';
import reviewsRouter from '../routes/reviews.routes.js';
import uploadRouter from '../routes/upload.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/reviews', reviewsRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/admin', adminRouter);
app.use(errorHandler);

const FILES = 'https://files.test';
const photo = (name: string, userId = testUser.id) => `${FILES}/reviews/${userId}/${name}.webp`;
const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object) =>
  request(app)[method](`/api/reviews${path}`).set('Cookie', getAuthCookie(testUser)).send(body);
const admin = (method: 'get' | 'post' | 'put', path: string, body?: object) =>
  request(app)[method](`/api/admin/reviews${path}`).set('Cookie', getAdminCookie()).send(body);

beforeEach(() => {
  resetAllMocks();
  deleteFile.mockReset().mockResolvedValue(undefined);
  Object.assign(config.r2, { publicUrl: FILES });
  mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
  Object.assign(mockPrisma, { $queryRaw: vi.fn().mockResolvedValue([]) });
  mockPrisma.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg as Promise<unknown>[]));
  mockPrisma.user.findUnique.mockResolvedValue(testUser);
  mockPrisma.product.findUnique.mockResolvedValue({ name: 'Soap', averageRating: 4, seller: { userId: 'seller-user' } });
  mockPrisma.product.update.mockResolvedValue({ id: 'p1', slug: 'soap', sku: null });
  mockPrisma.orderItem.findFirst.mockResolvedValue({ id: 'item1' });
  mockPrisma.review.create.mockResolvedValue({ id: 'r1' });
  mockPrisma.review.aggregate.mockResolvedValue({ _avg: { rating: 4.5 }, _count: { rating: 2 } });
});

describe('Writing a review', () => {
  it('saves it, updates the stars and tells the seller', async () => {
    const res = await call('post', '/product/p1', { rating: 5, title: '', comment: 'Smells wonderful', images: [photo('a')] });
    expect(res.status).toBe(201);
    expect(mockPrisma.review.create.mock.calls[0][0].data).toMatchObject({
      productId: 'p1', userId: testUser.id, rating: 5, title: null, comment: 'Smells wonderful', images: [photo('a')], isVerifiedPurchase: true, isApproved: true,
    });
    expect(mockPrisma.product.update.mock.calls[0][0].data).toEqual({ averageRating: 4.5, reviewCount: 2 });
    expect(mockPrisma.notification.create.mock.calls[0][0].data).toMatchObject({ userId: 'seller-user', linkUrl: '/seller/dashboard/reviews' });
  });

  it('is only for customers who received the product', async () => {
    mockPrisma.orderItem.findFirst.mockResolvedValue(null);
    expect((await call('post', '/product/p1', { rating: 5 })).status).toBe(403);
    expect(mockPrisma.orderItem.findFirst.mock.calls[0][0].where).toEqual({
      productId: 'p1', order: { userId: testUser.id }, sellerOrder: { status: 'DELIVERED' },
    });
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it("refuses the seller's own product", async () => {
    mockPrisma.product.findUnique.mockResolvedValue({ name: 'Soap', seller: { userId: testUser.id } });
    expect((await call('post', '/product/p1', { rating: 5 })).status).toBe(403);
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it('accepts the address the photo upload gives back', async () => {
    uploadProcessedImage.mockImplementation(async (_file: Buffer, key: string) => `${FILES}/${key}`);
    const res = await request(app).post('/api/upload/image').set('Cookie', getAuthCookie(testUser))
      .field('type', 'review').attach('image', Buffer.from('x'), { filename: 'me.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect((await call('post', '/product/p1', { rating: 5, images: [res.body.data.url] })).status).toBe(201);
  });

  it('refuses a second review', async () => {
    mockPrisma.review.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '5' }));
    expect((await call('post', '/product/p1', { rating: 5 })).status).toBe(409);
  });

  it.each([
    ['another website', 'https://evil.test/x.webp'],
    ["someone else's folder", photo('a', 'other')],
    ['a path out of the folder', `${FILES}/reviews/${testUser.id}/../other/a.webp`],
  ])('refuses a photo from %s', async (_name, url) => {
    expect((await call('post', '/product/p1', { rating: 5, images: [url] })).status).toBe(400);
    expect(mockPrisma.review.create).not.toHaveBeenCalled();
  });

  it.each([
    { rating: 0 }, { rating: 6 }, { rating: 4.5 }, {}, { rating: 5, comment: 'short' }, { rating: 5, title: 'ab' },
    { rating: 5, images: ['a', 'b', 'c', 'd', 'e'].map((n) => photo(n)) },
  ])('refuses %j', async (body) => {
    expect((await call('post', '/product/p1', body)).status).toBe(400);
  });
});

describe('Changing a review', () => {
  beforeEach(() => mockPrisma.review.findFirst.mockResolvedValue({ productId: 'p1', images: [photo('old'), photo('kept')] }));

  it('can remove the text and a photo, and recounts the stars', async () => {
    const res = await call('put', '/r1', { rating: 2, title: '', comment: null, images: [photo('kept')] });
    expect(res.status).toBe(200);
    expect(mockPrisma.review.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', userId: testUser.id });
    expect(mockPrisma.review.update.mock.calls[0][0].data).toMatchObject({ rating: 2, title: null, comment: null, images: [photo('kept')] });
    expect(mockPrisma.product.update).toHaveBeenCalledTimes(1);
    expect(deleteFile.mock.calls).toEqual([[`reviews/${testUser.id}/old.webp`]]);
  });

  it('keeps the photos when none are sent', async () => {
    await call('put', '/r1', { rating: 4 });
    expect(mockPrisma.review.update.mock.calls[0][0].data.images).toEqual([photo('old'), photo('kept')]);
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('deletes it with its photos', async () => {
    expect((await call('delete', '/r1')).status).toBe(200);
    expect(mockPrisma.review.delete).toHaveBeenCalledWith({ where: { id: 'r1' } });
    expect(deleteFile).toHaveBeenCalledTimes(2);
  });

  it("doesn't touch someone else's", async () => {
    mockPrisma.review.findFirst.mockResolvedValue(null);
    expect((await call('put', '/r1', { rating: 1 })).status).toBe(404);
    expect((await call('delete', '/r1')).status).toBe(404);
    expect(mockPrisma.review.update).not.toHaveBeenCalled();
    expect(mockPrisma.review.delete).not.toHaveBeenCalled();
  });
});

describe('Reading reviews', () => {
  const row = {
    id: 'r1', userId: 'u2', rating: 5, title: null, comment: 'Great', images: [], isVerifiedPurchase: true, createdAt: new Date(), editedAt: null,
    sellerReply: null, sellerRepliedAt: null, helpfulCount: 0, votes: [], user: { id: 'u2', firstName: 'Kofi', lastName: 'Mensah', avatarUrl: null },
  };
  beforeEach(() => {
    mockPrisma.review.findMany.mockResolvedValue([row]);
    mockPrisma.review.count.mockResolvedValue(1);
    mockPrisma.review.groupBy.mockResolvedValue([{ rating: 5, _count: { rating: 3 } }, { rating: 1, _count: { rating: 1 } }]);
  });

  it('shows only visible ones, without full names', async () => {
    const res = await request(app).get('/api/reviews/product/p1?rating=5&photos=true&sort=nonsense');
    expect(res.status).toBe(200);
    expect(mockPrisma.review.findMany.mock.calls[0][0].where).toEqual({
      productId: 'p1', isApproved: true, rating: 5, images: { isEmpty: false },
    });
    expect(res.body.data.reviews[0].user.name).toBe('Kofi M.');
    expect(JSON.stringify(res.body)).not.toContain('Mensah');
    expect(res.body.data).toMatchObject({ mine: null, canReview: false, summary: { totalReviews: 4, distribution: { 1: 1, 2: 0, 5: 3 } } });
  });

  it('says who can write one, and finds your own review even when hidden', async () => {
    mockPrisma.review.findUnique.mockResolvedValue(null);
    expect((await call('get', '/product/p1')).body.data.canReview).toBe(true);
    mockPrisma.review.findUnique.mockResolvedValue({ id: 'mine', rating: 1, title: null, comment: null, images: [], isApproved: false });
    expect((await call('get', '/product/p1')).body.data).toMatchObject({ canReview: false, mine: { id: 'mine', hidden: true } });
  });
});

describe('Reporting a review', () => {
  it('saves one report per person, never on your own review', async () => {
    mockPrisma.review.findFirst.mockResolvedValue({ userId: 'other' });
    expect((await call('post', '/r1/report', { reason: 'Spam or advertising' })).status).toBe(201);
    mockPrisma.reviewReport.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '5' }));
    expect((await call('post', '/r1/report', { reason: 'Spam or advertising' })).status).toBe(409);
    mockPrisma.review.findFirst.mockResolvedValue({ userId: testUser.id });
    expect((await call('post', '/r1/report', { reason: 'Spam or advertising' })).status).toBe(400);
  });
});

describe('Store ratings', () => {
  beforeEach(() => mockPrisma.sellerProfile.findUnique.mockResolvedValue({ userId: 'seller-user' }));

  it('needs a delivered order, one per customer, and never your own store', async () => {
    mockPrisma.sellerOrder.findFirst.mockResolvedValue(null);
    expect((await call('post', '/seller/s1', { rating: 5 })).status).toBe(403);
    mockPrisma.sellerOrder.findFirst.mockResolvedValue({ id: 'so1' });
    mockPrisma.sellerReview.create.mockResolvedValue({ id: 'x' });
    expect((await call('post', '/seller/s1', { rating: 5 })).status).toBe(201);
    mockPrisma.sellerReview.findFirst.mockResolvedValue({ id: 'x' });
    expect((await call('post', '/seller/s1', { rating: 5 })).status).toBe(409);
    mockPrisma.sellerProfile.findUnique.mockResolvedValue({ userId: testUser.id });
    expect((await call('post', '/seller/s1', { rating: 5 })).status).toBe(403);
    expect(mockPrisma.sellerReview.create).toHaveBeenCalledTimes(1);
  });

  it('lets the customer change and delete only their own', async () => {
    mockPrisma.sellerReview.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.sellerReview.deleteMany.mockResolvedValue({ count: 0 });
    expect((await call('put', '/seller/s1', { rating: 3 })).status).toBe(200);
    expect(mockPrisma.sellerReview.updateMany.mock.calls[0][0].where).toEqual({ sellerId: 's1', userId: testUser.id });
    expect((await call('delete', '/seller/s1')).status).toBe(404);
  });
});

describe('Moderation', () => {
  beforeEach(() => {
    mockPrisma.review.findUnique.mockResolvedValue({ isApproved: true, userId: 'u2', productId: 'p1', product: { name: 'Soap' } });
    mockPrisma.review.updateMany.mockResolvedValue({ count: 1 });
  });

  it('is for admins only', async () => {
    expect((await request(app).get('/api/admin/reviews').set('Cookie', getAuthCookie(testUser))).status).toBe(401);
    expect((await request(app).put('/api/admin/reviews/r1/visibility').send({ visible: false })).status).toBe(401);
    expect(mockPrisma.review.updateMany).not.toHaveBeenCalled();
  });

  it('hides a review: stars recounted, reports settled, customer told', async () => {
    expect((await admin('put', '/r1/visibility', { visible: false })).status).toBe(200);
    expect(mockPrisma.review.updateMany.mock.calls[0][0].data).toEqual({ isApproved: false });
    expect(mockPrisma.reviewReport.updateMany.mock.calls[0][0].where).toEqual({ reviewId: 'r1', resolvedAt: null });
    expect(mockPrisma.product.update).toHaveBeenCalledTimes(1);
    expect(mockPrisma.notification.create.mock.calls[0][0].data.userId).toBe('u2');
  });

  it('shows it again without a notice', async () => {
    expect((await admin('put', '/r1/visibility', { visible: true })).status).toBe(200);
    expect(mockPrisma.notification.create).not.toHaveBeenCalled();
  });

  it('filters the list to open reports', async () => {
    mockPrisma.review.findMany.mockResolvedValue([]);
    mockPrisma.review.count.mockResolvedValue(0);
    expect((await admin('get', '?status=reported')).status).toBe(200);
    expect(mockPrisma.review.findMany.mock.calls[0][0].where).toEqual({ reports: { some: { resolvedAt: null } } });
  });
});

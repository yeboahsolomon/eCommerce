/** The seller dashboard: figures, to-do counts, orders, products, coupons and wallet. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testSeller, testUser, getAuthCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import sellerRouter from '../routes/seller.routes.js';
import couponRouter from '../routes/seller-coupons.routes.js';
import productRouter from '../routes/products.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { percentChange, sellerDashboardService } from '../services/seller-dashboard.service.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/seller/coupons', couponRouter);
app.use('/api/seller', sellerRouter);
app.use('/api/products', productRouter);
app.use(errorHandler);

const STORE = testSeller.sellerProfile.id;
const as = (method: 'get' | 'post' | 'put' | 'delete', path: string) =>
  request(app)[method](`/api${path}`).set('Cookie', getAuthCookie(testSeller));

beforeEach(() => {
  resetAllMocks();
  mockPrisma.user.findUnique.mockResolvedValue(testSeller);
});

describe('overview figures', () => {
  const now = new Date('2026-12-17T15:00:00Z');

  beforeEach(() => {
    mockPrisma.sellerReview.aggregate.mockResolvedValue({ _avg: { rating: 4.5 }, _count: { rating: 2 } });
    mockPrisma.sellerWallet.findUnique.mockResolvedValue({ currentBalance: 700, pendingBalance: 300 });
    mockPrisma.product.count.mockResolvedValue(4);
    mockPrisma.orderItem.groupBy.mockResolvedValue([]);
  });

  it('fills in the days without sales and compares with the period before', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([
      { day: '2026-12-17', sales: 3000, orders: 2 }, // today
      { day: '2026-12-11', sales: 1000, orders: 2 }, // first day of the period
      { day: '2026-12-10', sales: 2000, orders: 4 }, // the period before
    ]);
    const data = await sellerDashboardService.overview(STORE, 7, now);

    expect(data.series).toHaveLength(7);
    expect(data.series[0]).toEqual({ date: '2026-12-11', salesInPesewas: 1000, orders: 2 });
    expect(data.series[1].salesInPesewas).toBe(0);
    expect(data.series[6].date).toBe('2026-12-17');
    expect(data.sales).toEqual({ totalInPesewas: 4000, change: 100 });
    expect(data.orders).toEqual({ total: 4, change: 0 });
    expect(data.averageOrderInPesewas).toBe(1000);
    expect(data.wallet).toEqual({ availableInPesewas: 700, pendingInPesewas: 300 });
  });

  it('has no percentage when there is nothing to compare with', () => {
    expect(percentChange(500, 0)).toBeNull();
    expect(percentChange(50, 100)).toBe(-50);
  });

  it('falls back to 30 days for a period it does not know', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([]);
    const res = await as('get', '/seller/stats?days=9999');
    expect(res.status).toBe(200);
    expect(res.body.data.series).toHaveLength(30);
    expect(res.body.data.averageOrderInPesewas).toBe(0);
  });

  it('is for sellers', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(testUser);
    expect((await request(app).get('/api/seller/stats').set('Cookie', getAuthCookie(testUser))).status).toBe(403);
    expect((await request(app).get('/api/seller/tasks')).status).toBe(401);
  });
});

describe('to-do counts', () => {
  it('only counts paid orders, and low stock apart from out of stock', async () => {
    mockPrisma.sellerOrder.count.mockResolvedValueOnce(3).mockResolvedValueOnce(2);
    mockPrisma.returnRequest.count.mockResolvedValue(1);
    mockPrisma.productQuestion.count.mockResolvedValue(5);
    mockPrisma.product.count.mockResolvedValueOnce(1).mockResolvedValueOnce(4);
    const res = await as('get', '/seller/tasks');
    expect(res.body.data).toEqual({ newOrders: 3, toShip: 2, returnRequests: 1, questions: 5, outOfStock: 1, lowStock: 3 });
    expect(mockPrisma.sellerOrder.count.mock.calls[0][0].where).toMatchObject({
      sellerId: STORE, status: 'PENDING', order: { status: { notIn: ['PENDING', 'PAYMENT_PENDING', 'FAILED'] } },
    });
  });
});

describe('orders', () => {
  const part = (over: object = {}, order: object = {}) => ({
    id: 'so1', status: 'PENDING', createdAt: new Date(), totalInPesewas: 5000, payoutAmountInPesewas: 4500, platformFeeInPesewas: 500,
    items: [{ id: 'i1', quantity: 1, unitPriceInPesewas: 5000, productName: 'Shirt', variantName: 'Red / L', productImage: null }],
    order: { orderNumber: 'GH-1', status: 'PAYMENT_PENDING', payment: { method: 'CARD' }, ...order },
    ...over,
  });

  it('marks what is not paid yet, cash orders and the option bought', async () => {
    mockPrisma.sellerOrder.findMany.mockResolvedValue([
      part(),
      part({ id: 'so2' }, { status: 'CONFIRMED', payment: { method: 'CASH_ON_DELIVERY' } }),
    ]);
    mockPrisma.sellerOrder.count.mockResolvedValue(2);
    const { orders } = (await as('get', '/seller/orders')).body.data;
    expect(orders[0]).toMatchObject({ awaitingPayment: true, payOnDelivery: false, earnings: 4500, items: [{ variantName: 'Red / L' }] });
    expect(orders[1]).toMatchObject({ awaitingPayment: false, payOnDelivery: true });
  });

  it('survives odd addresses and stays within this store', async () => {
    mockPrisma.sellerOrder.findMany.mockResolvedValue([]);
    mockPrisma.sellerOrder.count.mockResolvedValue(0);
    const res = await as('get', '/seller/orders?page=-4&limit=100000&status=nonsense&search=Ama');
    expect(res.status).toBe(200);
    const query = mockPrisma.sellerOrder.findMany.mock.calls[0][0];
    expect(query).toMatchObject({ skip: 0, take: 100 });
    expect(query.where.sellerId).toBe(STORE);
    expect(query.where.status).toBeUndefined();
    expect(query.where.order.OR).toHaveLength(3);
  });
});

describe('products', () => {
  it('keeps the search when filtering by stock', async () => {
    mockPrisma.product.findMany.mockResolvedValue([]);
    mockPrisma.product.count.mockResolvedValue(0);
    await as('get', '/seller/products?status=out_of_stock&search=kente');
    const [stock, search] = mockPrisma.product.findMany.mock.calls[0][0].where.AND;
    expect(stock.OR).toHaveLength(2);
    expect(search.OR[0].name.contains).toBe('kente');
  });

  it("doesn't open another store's product", async () => {
    mockPrisma.product.findFirst.mockResolvedValue(null);
    expect((await as('get', '/seller/products/p1')).status).toBe(404);
    expect(mockPrisma.product.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', sellerId: STORE });
  });

  describe('saving', () => {
    const kept = 'cltest0000000000variant1';
    beforeEach(() => {
      mockPrisma.product.findUnique.mockResolvedValue({ id: 'p1', name: 'Shirt', slug: 'shirt', sellerId: STORE, stockQuantity: 5 });
      mockPrisma.product.update.mockResolvedValue({ id: 'p1', priceInPesewas: 100 });
      mockPrisma.productVariant.updateMany.mockResolvedValue({ count: 1 });
    });

    it('changes options in place, so they stay in carts', async () => {
      const res = await as('put', '/products/p1').send({
        variants: [{ id: kept, name: 'Red', stockQuantity: 2, priceInPesewas: null }, { name: 'Blue', stockQuantity: 3 }],
      });
      expect(res.status).toBe(200);
      expect(mockPrisma.productVariant.deleteMany).toHaveBeenCalledWith({ where: { productId: 'p1', id: { notIn: [kept] } } });
      expect(mockPrisma.productVariant.updateMany.mock.calls[0][0].where).toEqual({ id: kept, productId: 'p1' });
      expect(mockPrisma.productVariant.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.product.update.mock.calls[0][0].data).toMatchObject({ hasVariants: true, stockQuantity: 5 });
    });

    it('can remove the "was" price', async () => {
      expect((await as('put', '/products/p1').send({ comparePriceInPesewas: null })).status).toBe(200);
      expect(mockPrisma.product.update.mock.calls[0][0].data).toEqual({ comparePriceInPesewas: null });
    });

    it("gives a renamed product its own address when the name's is taken", async () => {
      mockPrisma.product.findUnique
        .mockResolvedValueOnce({ id: 'p1', name: 'Shirt', slug: 'shirt', sellerId: STORE, stockQuantity: 5 })
        .mockResolvedValueOnce({ id: 'other' })
        .mockResolvedValueOnce(null);
      await as('put', '/products/p1').send({ name: 'Kente Cloth' });
      expect(mockPrisma.product.update.mock.calls[0][0].data.slug).toBe('kente-cloth-1');
    });
  });
});

describe('coupons', () => {
  const coupon = { code: ' save-10 ', discountType: 'percentage', discountValue: 10 };

  it('belongs to the store, which also pays for it', async () => {
    mockPrisma.coupon.create.mockResolvedValue({ id: 'c1' });
    const res = await as('post', '/seller/coupons').send({ ...coupon, sellerId: 'someone-else', paidByPlatform: true });
    expect(res.status).toBe(201);
    expect(mockPrisma.coupon.create.mock.calls[0][0].data).toEqual({
      code: 'SAVE-10', discountType: 'percentage', discountValue: 10, sellerId: STORE, paidByPlatform: false,
    });
  });

  it('refuses impossible discounts and codes in use', async () => {
    expect((await as('post', '/seller/coupons').send({ ...coupon, discountValue: 150 })).status).toBe(400);
    expect((await as('post', '/seller/coupons').send({ ...coupon, code: 'a b' })).status).toBe(400);
    mockPrisma.coupon.create.mockRejectedValue(Object.assign(new Error(), { code: 'P2002' }));
    expect((await as('post', '/seller/coupons').send(coupon)).status).toBe(409);
  });

  it("can't touch another store's coupon or delete a used one", async () => {
    mockPrisma.coupon.findFirst.mockResolvedValueOnce(null);
    expect((await as('put', '/seller/coupons/c1').send({ isActive: false })).status).toBe(404);
    mockPrisma.coupon.findFirst.mockResolvedValueOnce({ id: 'c1' });
    mockPrisma.coupon.deleteMany.mockResolvedValue({ count: 0 });
    expect((await as('delete', '/seller/coupons/c1')).status).toBe(409);
  });
});

describe('wallet', () => {
  it('tells real charges from the fee already taken out of a sale', async () => {
    mockPrisma.sellerWallet.upsert.mockResolvedValue({ id: 'w1', currentBalance: 1000, pendingBalance: 0, totalEarned: 1000, totalWithdrawn: 0 });
    mockPrisma.transaction.findMany
      .mockResolvedValueOnce([
        { id: '1', type: 'COMMISSION', amount: -50, referenceId: 'online' },
        { id: '2', type: 'COMMISSION', amount: -70, referenceId: 'cash' },
        { id: '3', type: 'SALE_CLEARED', amount: 1000, referenceId: 'x' },
        { id: '4', type: 'REFUND', amount: -200, referenceId: 'y' },
      ])
      .mockResolvedValueOnce([{ referenceId: 'online' }]);
    mockPrisma.transaction.count.mockResolvedValue(4);
    const { history } = (await as('get', '/seller/wallet')).body.data;
    expect(history.map((h: { changesTotal: boolean }) => h.changesTotal)).toEqual([false, true, false, true]);
    expect(history[3].amount).toBe(-2);
  });
});

/**
 * Coupons, returns, delivery progress, product questions, review replies and
 * votes, stock alerts and price-drop notices.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testUser, testSeller, testProduct, getAuthCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import checkoutRouter from '../routes/checkout.routes.js';
import ordersRouter from '../routes/orders.routes.js';
import questionsRouter from '../routes/questions.routes.js';
import reviewsRouter from '../routes/reviews.routes.js';
import sellerRouter from '../routes/seller.routes.js';
import stockAlertsRouter from '../routes/stock-alerts.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { applyCoupon } from '../services/coupon.service.js';
import { emailService } from '../services/email.service.js';
import { closeUnpaidOrder } from '../services/order-stock.service.js';
import { quoteReturn } from '../services/return.service.js';
import { releaseSellerEarnings, syncOrderProgress } from '../services/seller-order.service.js';
import { isBuyable, sendBackInStockAlerts, sendPriceDropAlerts } from '../services/shopper-alerts.service.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/checkout', checkoutRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/questions', questionsRouter);
app.use('/api/reviews', reviewsRouter);
app.use('/api/seller', sellerRouter);
app.use('/api/stock-alerts', stockAlertsRouter);
app.use(errorHandler);

const SELLER_ID = testSeller.sellerProfile.id;
const DAY = 24 * 60 * 60 * 1000;
const buyer = () => getAuthCookie(testUser);
const seller = () => getAuthCookie(testSeller);
const asSeller = () => {
  mockPrisma.user.findUnique.mockResolvedValue(testSeller);
  mockPrisma.sellerProfile.findUnique.mockResolvedValue({ id: SELLER_ID, userId: testSeller.id, businessName: 'Ama Store' });
};

beforeEach(() => {
  resetAllMocks();
  Object.assign(mockPrisma, { $queryRaw: vi.fn().mockResolvedValue([]), $executeRaw: vi.fn().mockResolvedValue(0) });
  mockPrisma.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg as Promise<unknown>[]));
  mockPrisma.user.findUnique.mockResolvedValue(testUser);
  mockPrisma.notification.create.mockResolvedValue({});
});

const coupon = (overrides: object = {}) => ({
  code: 'SAVE10', isActive: true, discountType: 'percentage', discountValue: 10, sellerId: null,
  startsAt: new Date(Date.now() - DAY), expiresAt: null, usageLimit: null, usageCount: 0,
  minOrderInPesewas: null, maxDiscountInPesewas: null, ...overrides,
});

describe('Coupons', () => {
  const carts = new Map([['s1', 10000], ['s2', 5000]]);

  it.each([
    ['unknown', null],
    ['switched off', coupon({ isActive: false })],
    ['expired', coupon({ expiresAt: new Date(Date.now() - DAY) })],
    ['not started', coupon({ startsAt: new Date(Date.now() + DAY) })],
    ['used up', coupon({ usageLimit: 5, usageCount: 5 })],
    ['below the minimum', coupon({ minOrderInPesewas: 15001 })],
    ["another store's", coupon({ sellerId: 's3' })],
  ])('refuses a code that is %s', async (_name, row) => {
    mockPrisma.coupon.findUnique.mockResolvedValue(row);
    await expect(applyCoupon('save10', carts)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('splits the discount between sellers without losing a pesewa', async () => {
    mockPrisma.coupon.findUnique.mockResolvedValue(coupon({ discountType: 'fixed', discountValue: 100 }));
    const { discountInPesewas, shares } = await applyCoupon(' save10 ', new Map([['a', 1000], ['b', 1000], ['c', 1000]]));
    expect(mockPrisma.coupon.findUnique).toHaveBeenCalledWith({ where: { code: 'SAVE10' } });
    expect(discountInPesewas).toBe(100);
    expect([...shares.values()].reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("only discounts the store's own items for a store coupon", async () => {
    mockPrisma.coupon.findUnique.mockResolvedValue(coupon({ sellerId: 's2', discountType: 'fixed', discountValue: 99999 }));
    const { discountInPesewas, shares } = await applyCoupon('SAVE10', carts);
    expect(discountInPesewas).toBe(5000);
    expect([...shares]).toEqual([['s2', 5000]]);
  });

  describe('checkout preview', () => {
    const preview = (couponCode?: string) => {
      const product = { ...testProduct, id: 'p1', sellerId: 's1', seller: { id: 's1', ghanaRegion: 'Greater Accra' }, deliveryFeeInPesewas: 0 };
      mockPrisma.cart.findUnique.mockResolvedValue({
        id: 'c1', userId: testUser.id,
        items: [{ id: 'i1', productId: 'p1', quantity: 2, product, variant: { id: 'v1', priceInPesewas: 20000 } }],
      });
      mockPrisma.product.findMany.mockResolvedValue([product]);
      return request(app).post('/api/checkout/calculate').set('Cookie', buyer())
        .send({ shippingRegion: 'Greater Accra', shippingCity: 'Accra', couponCode });
    };

    it("uses the chosen option's price and takes off the coupon", async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue(coupon());
      const { data } = (await preview('save10')).body;
      expect(data).toMatchObject({
        subtotal: 40000, discount: 4000, coupon: { code: 'SAVE10', discountInPesewas: 4000 }, couponError: null,
        total: 36000 + data.shipping,
      });
    });

    it('still prices the order when the code is bad, and says why', async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue(null);
      const res = await preview('NOPE');
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ subtotal: 40000, discount: 0, coupon: null, couponError: "This coupon code isn't valid." });
    });
  });

  it('gives the use back when an unpaid order is closed', async () => {
    mockPrisma.order.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.orderItem.findMany.mockResolvedValue([]);
    mockPrisma.order.findUnique.mockResolvedValue({ couponCode: 'SAVE10' });
    await closeUnpaidOrder('o1', 'CANCELLED', 'test');
    expect(mockPrisma.coupon.updateMany).toHaveBeenCalledWith({
      where: { code: 'SAVE10', usageCount: { gt: 0 } }, data: { usageCount: { decrement: 1 } },
    });
  });

  it.each([
    // Sale 10000, coupon 2000, fee 500: the buyer handed over 8000
    ['pays a cash seller back a coupon the platform pays for', { platformFeeInPesewas: 500, payoutAmountInPesewas: 9500 }, -1500],
    // Fee is 5% of 8000; the seller gave up the 2000 themselves
    ['only charges a cash seller the fee when they pay for the coupon', { platformFeeInPesewas: 400, payoutAmountInPesewas: 7600 }, 400],
  ])('%s', async (_name, amounts, charged) => {
    mockPrisma.sellerWallet.findUnique.mockResolvedValue({ id: 'w1', currentBalance: 0 });
    mockPrisma.transaction.count.mockResolvedValue(0);
    mockPrisma.payment.findUnique.mockResolvedValue({ method: 'CASH_ON_DELIVERY' });
    await releaseSellerEarnings(mockPrisma as never, {
      id: 'so1', orderId: 'o1', sellerId: 's1', subtotalInPesewas: 10000, discountInPesewas: 2000, ...amounts,
    }, 'GH-1');
    expect(mockPrisma.sellerWallet.update.mock.calls[0][0].data).toEqual({ currentBalance: { decrement: charged } });
    expect(mockPrisma.transaction.create.mock.calls[0][0].data).toMatchObject({ amount: -charged, balanceAfter: -charged });
  });
});

describe('Public order tracking', () => {
  it('never asks the database for anything that identifies the buyer', async () => {
    mockPrisma.order.findUnique.mockResolvedValue({ orderNumber: 'GH-1' });
    expect((await request(app).get('/api/orders/track/GH-1')).status).toBe(200);
    const fields = Object.keys(mockPrisma.order.findUnique.mock.calls[0][0].select);
    for (const field of ['id', 'userId', 'shippingFullName', 'shippingPhone', 'shippingStreetAddress', 'shippingGpsAddress', 'customerEmail', 'customerPhone', 'payment'])
      expect(fields).not.toContain(field);
  });
});

describe('Order progress', () => {
  it.each([
    [['PROCESSING', 'PENDING'], 'PROCESSING'],
    [['SHIPPED', 'PENDING'], 'PARTIALLY_SHIPPED'],
    [['SHIPPED', 'DELIVERED'], 'SHIPPED'],
    [['DELIVERED', 'CANCELLED'], 'DELIVERED'],
  ])('%j makes the order %s', async (statuses, expected) => {
    mockPrisma.sellerOrder.findMany.mockResolvedValue(statuses.map((status) => ({ status })));
    await syncOrderProgress(mockPrisma as never, 'o1');
    const { where, data } = mockPrisma.order.updateMany.mock.calls[0][0];
    expect(data).toEqual({ status: expected });
    // Never backwards, and never an unpaid or closed order
    expect(where.status.in).not.toContain(expected);
    for (const status of ['PAYMENT_PENDING', 'CANCELLED', 'REFUNDED', 'FAILED']) expect(where.status.in).not.toContain(status);
  });

  const ship = (body: object) => request(app).patch('/api/seller/orders/so1/status').set('Cookie', seller()).send(body);

  it('tells the buyer, with the tracking number, when a seller ships', async () => {
    asSeller();
    const sendEmail = vi.spyOn(emailService, 'sendOrderShippedEmail').mockResolvedValue();
    mockPrisma.sellerOrder.findUnique.mockResolvedValue({ id: 'so1', sellerId: SELLER_ID, status: 'PROCESSING', order: { status: 'CONFIRMED' } });
    mockPrisma.sellerOrder.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.sellerOrder.findMany.mockResolvedValue([{ status: 'SHIPPED' }]);
    mockPrisma.sellerOrder.findUniqueOrThrow.mockResolvedValue({
      id: 'so1', orderId: 'o1', status: 'SHIPPED', trackingNumber: 'TRK1', items: [{ productName: 'Soap', quantity: 1 }],
      order: { userId: 'buyer1', orderNumber: 'GH-1', customerEmail: 'b@x.com', shippingFullName: 'Esi' },
    });

    expect((await ship({ status: 'SHIPPED', trackingNumber: 'TRK1', trackingUrl: 'https://courier.example/TRK1' })).status).toBe(200);
    expect(mockPrisma.sellerOrder.updateMany.mock.calls[0][0].data).toMatchObject({ trackingNumber: 'TRK1', trackingUrl: 'https://courier.example/TRK1' });
    expect(mockPrisma.notification.create.mock.calls[0][0].data).toMatchObject({
      userId: 'buyer1', message: expect.stringContaining('TRK1'), linkUrl: '/account/orders/o1',
    });
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'b@x.com', trackingNumber: 'TRK1' }));
    sendEmail.mockRestore();
  });

  it("won't ship an unpaid order or accept a script as a tracking link", async () => {
    asSeller();
    mockPrisma.sellerOrder.findUnique.mockResolvedValue({ id: 'so1', sellerId: SELLER_ID, status: 'PROCESSING', order: { status: 'PAYMENT_PENDING' } });
    expect((await ship({ status: 'SHIPPED' })).status).toBe(409);
    expect((await ship({ status: 'SHIPPED', trackingUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect(mockPrisma.sellerOrder.updateMany).not.toHaveBeenCalled();
  });
});

describe('Returns', () => {
  const ask = (items: object[] = [{ orderItemId: 'i1', quantity: 1 }]) => request(app).post('/api/orders/o1/returns').set('Cookie', buyer())
    .send({ sellerOrderId: 'so1', reason: 'Damaged', details: 'The lid is cracked.', items });
  const part = (overrides: object = {}) => ({
    status: 'DELIVERED', deliveredAt: new Date(Date.now() - 2 * DAY), updatedAt: new Date(),
    seller: { userId: 'sellerUser' }, order: { orderNumber: 'GH-1' }, returnRequests: [],
    items: [{ id: 'i1', productName: 'Soap', quantity: 3, returnedQuantity: 1 }, { id: 'i2', productName: 'Towel', quantity: 1, returnedQuantity: 0 }],
    ...overrides,
  });
  const held = (status: string, quantity: number) => part({ returnRequests: [{ status, items: [{ orderItemId: 'i1', quantity }] }] });

  it("creates a request for the chosen items of the buyer's own order and tells the seller", async () => {
    mockPrisma.sellerOrder.findFirst.mockResolvedValue(held('REQUESTED', 1));
    mockPrisma.returnRequest.create.mockResolvedValue({ id: 'r1', status: 'REQUESTED' });
    expect((await ask()).status).toBe(201);
    expect(mockPrisma.sellerOrder.findFirst.mock.calls[0][0].where).toEqual({ id: 'so1', orderId: 'o1', order: { userId: testUser.id } });
    expect(mockPrisma.returnRequest.create.mock.calls[0][0].data.items).toEqual({ create: [{ orderItemId: 'i1', quantity: 1 }] });
    expect(mockPrisma.notification.create.mock.calls[0][0].data.userId).toBe('sellerUser');
  });

  it.each([
    ["someone else's order", null, 404],
    ['not delivered yet', part({ status: 'SHIPPED' }), 400],
    ['already refunded', part({ status: 'REFUNDED' }), 409],
    ['after the 7 days', part({ deliveredAt: new Date(Date.now() - 8 * DAY) }), 400],
    ['already requested', held('REQUESTED', 2), 409],
    ['already declined', held('REJECTED', 2), 409],
    ["an item that isn't in this order", part({ items: [] }), 400],
  ])('refuses: %s', async (_name, row, status) => {
    mockPrisma.sellerOrder.findFirst.mockResolvedValue(row);
    expect((await ask()).status).toBe(status);
    expect(mockPrisma.returnRequest.create).not.toHaveBeenCalled();
  });

  it('refuses more units than are left, also when split over two lines', async () => {
    mockPrisma.sellerOrder.findFirst.mockResolvedValue(part());
    expect((await ask([{ orderItemId: 'i1', quantity: 2 }, { orderItemId: 'i1', quantity: 1 }])).status).toBe(409);
    expect((await ask([])).status).toBe(400);
    expect(mockPrisma.returnRequest.create).not.toHaveBeenCalled();
  });

  it('works out what some of the items are worth, and adds delivery only when all are returned', () => {
    const sold = {
      subtotalInPesewas: 10000, discountInPesewas: 1000, totalInPesewas: 9500, platformFeeInPesewas: 450, payoutAmountInPesewas: 8550,
      items: [
        { id: 'i1', quantity: 2, returnedQuantity: 0, unitPriceInPesewas: 3000 },
        { id: 'i2', quantity: 1, returnedQuantity: 0, unitPriceInPesewas: 4000 },
      ],
    };
    expect(quoteReturn(sold, [{ orderItemId: 'i1', quantity: 1 }])).toEqual({ whole: false, goods: 3000, refund: 2700, payout: 2565, fee: 135 });
    expect(quoteReturn(sold, [{ orderItemId: 'i1', quantity: 2 }, { orderItemId: 'i2', quantity: 1 }])).toMatchObject({ whole: true, refund: 9500, payout: 8550 });
  });

  it("lets a seller answer only their own store's request, once", async () => {
    asSeller();
    const answer = () => request(app).put('/api/seller/returns/r1').set('Cookie', seller()).send({ status: 'APPROVED', note: 'Please send it back.' });
    const row = { id: 'r1', status: 'APPROVED', userId: 'buyer1', sellerOrder: { orderId: 'o1', order: { orderNumber: 'GH-1' }, seller: { businessName: 'Ama Store' } } };

    mockPrisma.returnRequest.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.returnRequest.findFirst.mockResolvedValue(row);
    expect((await answer()).status).toBe(200);
    expect(mockPrisma.returnRequest.updateMany.mock.calls[0][0].where).toEqual({ id: 'r1', sellerOrder: { sellerId: SELLER_ID }, status: 'REQUESTED' });
    expect(mockPrisma.notification.create.mock.calls[0][0].data.userId).toBe('buyer1');

    mockPrisma.returnRequest.updateMany.mockResolvedValue({ count: 0 });
    expect((await answer()).status).toBe(409);
    mockPrisma.returnRequest.findFirst.mockResolvedValue(null);
    expect((await answer()).status).toBe(404);
    expect(mockPrisma.notification.create).toHaveBeenCalledTimes(1);
  });
});

describe('Product questions', () => {
  it('shows strangers only answered questions', async () => {
    mockPrisma.productQuestion.findMany.mockResolvedValue([]);
    mockPrisma.productQuestion.count.mockResolvedValue(0);
    await request(app).get('/api/questions/product/p1');
    await request(app).get('/api/questions/product/p1').set('Cookie', buyer());
    const [guest, member] = mockPrisma.productQuestion.findMany.mock.calls.map(([q]) => q.where.OR);
    expect(guest).toEqual([{ answeredAt: { not: null } }]);
    expect(member).toEqual([{ answeredAt: { not: null } }, { userId: testUser.id }]);
  });

  it('sends the question to the seller', async () => {
    mockPrisma.product.findFirst.mockResolvedValue({ name: 'Soap', seller: { userId: 'sellerUser' } });
    mockPrisma.productQuestion.create.mockResolvedValue({ id: 'q1' });
    const res = await request(app).post('/api/questions/product/p1').set('Cookie', buyer()).send({ question: 'Is it scented?' });
    expect(res.status).toBe(201);
    expect(mockPrisma.notification.create.mock.calls[0][0].data.userId).toBe('sellerUser');
  });

  it("can't be answered by another seller, and notifies only for the first answer", async () => {
    asSeller();
    const answer = () => request(app).put('/api/questions/q1/answer').set('Cookie', seller()).send({ answer: 'Yes, lavender.' });
    mockPrisma.productQuestion.findFirst.mockResolvedValue(null);
    expect((await answer()).status).toBe(404);

    mockPrisma.productQuestion.findFirst.mockResolvedValue({ userId: 'buyer1', product: { name: 'Soap', slug: 'soap' } });
    mockPrisma.productQuestion.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    expect((await answer()).status).toBe(200);
    expect((await answer()).status).toBe(200);
    expect(mockPrisma.notification.create).toHaveBeenCalledTimes(1);
  });

  it('is for sellers only', async () => {
    expect((await request(app).get('/api/questions/seller').set('Cookie', buyer())).status).toBe(403);
  });
});

describe('Reviews', () => {
  const vote = () => request(app).post('/api/reviews/r1/helpful').set('Cookie', buyer());

  it('switches a helpful vote on and off', async () => {
    mockPrisma.review.findFirst.mockResolvedValue({ userId: 'other' });
    mockPrisma.review.update.mockResolvedValue({ helpfulCount: 1 });
    mockPrisma.reviewVote.deleteMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    expect((await vote()).body.data.votedHelpful).toBe(true);
    expect((await vote()).body.data.votedHelpful).toBe(false);
    expect(mockPrisma.review.update.mock.calls.map(([q]) => q.data.helpfulCount)).toEqual([{ increment: 1 }, { decrement: 1 }]);
  });

  it("doesn't count votes for your own review", async () => {
    mockPrisma.review.findFirst.mockResolvedValue({ userId: testUser.id });
    expect((await vote()).status).toBe(400);
    expect(mockPrisma.reviewVote.create).not.toHaveBeenCalled();
  });

  it("lets a seller reply only to reviews of their own products", async () => {
    asSeller();
    mockPrisma.review.findFirst.mockResolvedValue(null);
    const res = await request(app).put('/api/reviews/r1/reply').set('Cookie', seller()).send({ reply: 'Thank you!' });
    expect(res.status).toBe(404);
    expect(mockPrisma.review.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', product: { sellerId: SELLER_ID } });
    expect(mockPrisma.review.update).not.toHaveBeenCalled();
  });
});

describe('Stock alerts', () => {
  const soldOut = { name: 'Soap', slug: 'soap', stockQuantity: 0, trackInventory: true, allowBackorder: false, hasVariants: false, variants: [] as { name: string; stockQuantity: number }[] };
  const user = { id: 'u1', email: 'u@x.com', firstName: 'Esi' };
  const add = () => request(app).post('/api/stock-alerts').set('Cookie', buyer()).send({ productId: 'p1' });

  it('knows when something can be bought', () => {
    const variants = [{ name: 'Red', stockQuantity: 0 }, { name: 'Blue', stockQuantity: 2 }];
    expect(isBuyable(soldOut)).toBe(false);
    expect(isBuyable({ ...soldOut, allowBackorder: true })).toBe(true);
    expect(isBuyable({ ...soldOut, hasVariants: true, variants })).toBe(true);
    expect(isBuyable({ ...soldOut, hasVariants: true, variants }, 'Red')).toBe(false);
    expect(isBuyable({ ...soldOut, hasVariants: true, variants }, 'Green')).toBe(false);
  });

  it('is only for things that are sold out', async () => {
    mockPrisma.stockAlert.count.mockResolvedValue(0);
    mockPrisma.product.findFirst.mockResolvedValue(soldOut);
    expect((await add()).status).toBe(201);
    mockPrisma.product.findFirst.mockResolvedValue({ ...soldOut, stockQuantity: 3 });
    expect((await add()).status).toBe(400);
    expect(mockPrisma.stockAlert.upsert).toHaveBeenCalledTimes(1);
  });

  it('tells each waiting shopper once, when it is back', async () => {
    mockPrisma.stockAlert.findMany.mockResolvedValue([
      { id: 'a1', variantName: '', user, product: { ...soldOut, stockQuantity: 5 } },
      { id: 'a2', variantName: '', user, product: soldOut },
      { id: 'a3', variantName: '', user, product: { ...soldOut, stockQuantity: 5 } },
    ]);
    // a3 was already taken by another server
    mockPrisma.stockAlert.deleteMany.mockImplementation(async ({ where }: { where: { id: string } }) => ({ count: where.id === 'a1' ? 1 : 0 }));
    expect(await sendBackInStockAlerts()).toBe(1);
    expect(mockPrisma.stockAlert.deleteMany).not.toHaveBeenCalledWith({ where: { id: 'a2' } });
    expect(mockPrisma.notification.create).toHaveBeenCalledTimes(1);
  });

  it('announces a price drop once', async () => {
    const drop = { itemId: 'w1', oldPrice: 5000, newPrice: 4000, name: 'Soap', slug: 'soap', ...user };
    Object.assign(mockPrisma, { $queryRaw: vi.fn().mockResolvedValue([drop]) });
    mockPrisma.wishlistItem.updateMany.mockResolvedValue({ count: 1 });
    expect(await sendPriceDropAlerts()).toBe(1);
    expect(mockPrisma.wishlistItem.updateMany).toHaveBeenCalledWith({
      where: { id: 'w1', priceWhenSavedInPesewas: 5000 }, data: { priceWhenSavedInPesewas: 4000 },
    });
    mockPrisma.wishlistItem.updateMany.mockResolvedValue({ count: 0 });
    expect(await sendPriceDropAlerts()).toBe(0);
    expect(mockPrisma.notification.create).toHaveBeenCalledTimes(1);
  });
});

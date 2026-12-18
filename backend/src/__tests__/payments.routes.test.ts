/**
 * Paying for orders through Paystack: starting a payment, the webhook, the
 * customer's return page, and closing orders that were never paid.
 *
 * Prisma is replaced by a small in-memory payment and order whose guarded
 * updates behave like the database's, so replays and races can be tested.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {
  mockPrisma,
  mockPaystackService,
  testUser,
  testOrder,
  testPayment,
  getAuthCookie,
  resetAllMocks,
} from './test-helpers.js';

const { closeUnpaidOrder, emailSellersNewOrder, sendPaymentConfirmationEmail } = vi.hoisted(() => ({
  closeUnpaidOrder: vi.fn(),
  emailSellersNewOrder: vi.fn(),
  sendPaymentConfirmationEmail: vi.fn(),
}));

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
vi.mock('../services/paystack.service.js', () => ({ paystackService: mockPaystackService }));
vi.mock('../services/order-stock.service.js', () => ({ closeUnpaidOrder }));
vi.mock('../services/seller-alerts.service.js', () => ({ emailSellersNewOrder }));
vi.mock('../services/email.service.js', () => ({ emailService: { sendPaymentConfirmationEmail } }));
vi.mock('../services/payout.service.js', () => ({ payoutService: { settle: vi.fn() } }));

import paymentRoutes from '../routes/payments.routes.js';
import webhookRoutes from '../routes/webhook.routes.js';
import { paymentService, PAYMENT_WINDOW_MINUTES } from '../services/payment.service.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

function createApp() {
  const app = express();
  // As in index.ts: webhooks keep their raw bytes for the signature check
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        if (req.url?.includes('/webhook')) (req as any).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use(cookieParser());
  app.use('/api/payments', paymentRoutes);
  app.use('/webhook', webhookRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

// ==================== AN IN-MEMORY PAYMENT AND ORDER ====================

const REF = testPayment.gatewayReference;
const TOTAL = testPayment.amountInPesewas;
let payment: Record<string, any>;
let orderStatus: string;

const matches = (value: string, rule: any) =>
  rule === undefined ||
  (typeof rule === 'string' ? value === rule : rule.in ? rule.in.includes(value) : rule.notIn ? !rule.notIn.includes(value) : true);

function useFakeDatabase() {
  payment = { ...testPayment, status: 'PROCESSING', order: undefined };
  orderStatus = 'PAYMENT_PENDING';
  const withOrder = () => ({
    ...payment,
    order: { id: testOrder.id, orderNumber: testOrder.orderNumber, userId: testUser.id, status: orderStatus },
  });

  mockPrisma.$transaction.mockImplementation(async (arg: any) => (typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg)));
  mockPrisma.payment.findFirst.mockImplementation(async ({ where }: any) => {
    if (where.gatewayReference && where.gatewayReference !== payment.gatewayReference) return null;
    if (where.orderId && where.orderId !== testOrder.id) return null;
    if (where.order?.userId && where.order.userId !== testUser.id) return null;
    return withOrder();
  });
  mockPrisma.payment.findUnique.mockImplementation(async () => ({ ...payment }));
  mockPrisma.payment.updateMany.mockImplementation(async ({ where, data }: any) => {
    if (!matches(payment.status, where.status)) return { count: 0 };
    Object.assign(payment, data);
    return { count: 1 };
  });
  mockPrisma.payment.update.mockImplementation(async ({ data }: any) => Object.assign(payment, data));
  mockPrisma.payment.upsert.mockImplementation(async ({ update }: any) => Object.assign(payment, update));
  mockPrisma.order.updateMany.mockImplementation(async ({ where, data }: any) => {
    if (!matches(orderStatus, where.status)) return { count: 0 };
    orderStatus = data.status;
    return { count: 1 };
  });
  mockPrisma.order.findUnique.mockResolvedValue({
    ...testOrder,
    status: orderStatus,
    user: { email: testUser.email, firstName: 'Kwame' },
    sellerOrders: [
      { id: 'so1', sellerId: 'seller1', status: 'PENDING', payoutAmountInPesewas: 2700000, platformFeeInPesewas: 300000 },
    ],
  });
  mockPrisma.order.findFirst.mockImplementation(async ({ where }: any) =>
    where.userId && where.userId !== testUser.id
      ? null
      : { ...testOrder, status: orderStatus, payment: { ...payment }, user: { email: testUser.email } },
  );
  mockPrisma.sellerWallet.upsert.mockResolvedValue({ id: 'w1', pendingBalance: 0 });
  mockPrisma.refund.create.mockResolvedValue({});
}

const paid = (overrides: Record<string, unknown> = {}) => ({
  status: 'success',
  reference: REF,
  amount: TOTAL,
  currency: 'GHS',
  channel: 'card',
  paid_at: '2026-12-18T10:00:00.000Z',
  authorization: { last4: '4081', card_type: 'visa ' },
  metadata: { orderId: testOrder.id },
  ...overrides,
});

/** The payment problems raised for a person to look at */
const alerts = () => mockPrisma.paymentAlert.upsert.mock.calls.map(([arg]: any) => arg.create);

const sale = () =>
  mockPrisma.transaction.create.mock.calls.filter(([arg]: any) => arg.data.type === 'SALE');

// ==================== TESTS ====================

describe('Paystack payments', () => {
  let app: express.Express;

  beforeEach(() => {
    resetAllMocks();
    useFakeDatabase();
    app = createApp();
    mockPrisma.user.findUnique.mockResolvedValue(testUser);
    closeUnpaidOrder.mockReset().mockResolvedValue(true);
    emailSellersNewOrder.mockReset().mockResolvedValue(undefined);
    sendPaymentConfirmationEmail.mockReset().mockResolvedValue(undefined);
    mockPaystackService.verifyWebhookSignature.mockReturnValue(true);
    mockPaystackService.createRefund.mockResolvedValue(true);
    mockPrisma.paymentAlert.upsert.mockResolvedValue({});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  describe('the webhook', () => {
    const send = (body: object, path = '/webhook/paystack') =>
      request(app).post(path).set('x-paystack-signature', 'sig').set('content-type', 'application/json').send(JSON.stringify(body));

    it('checks the signature over the exact bytes Paystack sent', async () => {
      const body = '{"event":"charge.success",  "data":{"reference":"x","amount":1}}';
      await request(app).post('/webhook/paystack').set('x-paystack-signature', 'sig').set('content-type', 'application/json').send(body);
      const [raw, signature] = mockPaystackService.verifyWebhookSignature.mock.calls[0];
      expect(Buffer.isBuffer(raw) && raw.toString()).toBe(body);
      expect(signature).toBe('sig');
    });

    it("refuses, in production, a webhook from an address that isn't Paystack's", async () => {
      const { config } = await import('../config/env.js');
      const before = config.nodeEnv;
      (config as { nodeEnv: string }).nodeEnv = 'production';
      try {
        const res = await send({ event: 'charge.success', data: paid() });
        expect(res.status).toBe(403);
        expect(payment.status).toBe('PROCESSING');
      } finally {
        (config as { nodeEnv: string }).nodeEnv = before;
      }
    });

    it('ignores a webhook with a wrong signature', async () => {
      mockPaystackService.verifyWebhookSignature.mockReturnValue(false);
      const res = await send({ event: 'charge.success', data: paid() });
      expect(res.status).toBe(401);
      expect(payment.status).toBe('PROCESSING');
      expect(mockPrisma.payment.findFirst).not.toHaveBeenCalled();
    });

    it('confirms the order, holds the seller\'s earnings and tells the buyer and sellers', async () => {
      const res = await send({ event: 'charge.success', data: paid() });
      expect(res.status).toBe(200);
      expect(payment).toMatchObject({ status: 'SUCCESS', method: 'CARD', cardLast4: '4081', cardBrand: 'visa' });
      expect(orderStatus).toBe('CONFIRMED');
      expect(mockPrisma.sellerWallet.update).toHaveBeenCalledWith({
        where: { id: 'w1' },
        data: { pendingBalance: { increment: 2700000 }, totalEarned: { increment: 2700000 } },
      });
      expect(sale()).toHaveLength(1);
      expect(sale()[0][0].data.referenceId).toBe('so1');
      await vi.waitFor(() => expect(emailSellersNewOrder).toHaveBeenCalledWith(testOrder.id));
      expect(sendPaymentConfirmationEmail).toHaveBeenCalledTimes(1);
      // Seller orders stay PENDING: the seller starts preparing them, as with pay on delivery
      expect(mockPrisma.sellerOrder.updateMany).not.toHaveBeenCalled();
    });

    it('works at the older address /api/payments/paystack/webhook too', async () => {
      const res = await send({ event: 'charge.success', data: paid() }, '/api/payments/paystack/webhook');
      expect(res.status).toBe(200);
      expect(payment.status).toBe('SUCCESS');
    });

    it('settles once when the webhook repeats and the return page also checks', async () => {
      mockPaystackService.verifyTransaction.mockResolvedValue({ status: true, data: paid() });
      await send({ event: 'charge.success', data: paid() });
      await send({ event: 'charge.success', data: paid() });
      await request(app).get(`/api/payments/paystack/verify/${REF}`).set('Cookie', getAuthCookie(testUser));
      expect(sale()).toHaveLength(1);
      expect(emailSellersNewOrder).toHaveBeenCalledTimes(1);
    });

    it('does not confirm an order when the amount paid is not the order\'s total', async () => {
      await send({ event: 'charge.success', data: paid({ amount: 100 }) });
      expect(payment.status).toBe('PROCESSING');
      expect(payment.failureReason).toMatch(/GHS 1\.00 paid; the order is GHS 30000\.00/);
      expect(orderStatus).toBe('PAYMENT_PENDING');
      expect(sale()).toHaveLength(0);
      expect(alerts()).toEqual([
        expect.objectContaining({ kind: 'AMOUNT_MISMATCH', reference: REF, orderNumber: testOrder.orderNumber, amountInPesewas: 100 }),
      ]);
    });

    it('raises an alert for money that matches no order', async () => {
      const res = await send({ event: 'charge.success', data: paid({ reference: 'GHM-NOT-OURS', metadata: {} }) });
      expect(res.status).toBe(200);
      expect(alerts()).toEqual([
        expect.objectContaining({ kind: 'UNMATCHED_PAYMENT', reference: 'GHM-NOT-OURS', amountInPesewas: TOTAL }),
      ]);
      expect(payment.status).toBe('PROCESSING');
    });

    it('raises an alert when an order is paid twice, and settles it only once', async () => {
      await send({ event: 'charge.success', data: paid() });
      await send({ event: 'charge.success', data: paid({ reference: 'GHM-SECOND-PAYMENT' }) });
      expect(alerts()).toEqual([
        expect.objectContaining({ kind: 'DOUBLE_PAYMENT', reference: 'GHM-SECOND-PAYMENT', orderId: testOrder.id }),
      ]);
      expect(sale()).toHaveLength(1);
    });

    it('does not raise an alert when Paystack repeats the same success', async () => {
      await send({ event: 'charge.success', data: paid() });
      await send({ event: 'charge.success', data: paid() });
      expect(alerts()).toEqual([]);
    });

    it('still handles the payment when the alert cannot be saved', async () => {
      mockPrisma.paymentAlert.upsert.mockRejectedValue(new Error('database down'));
      const res = await send({ event: 'charge.success', data: paid({ amount: 100 }) });
      expect(res.status).toBe(200);
      expect(payment.failureReason).toMatch(/GHS 1\.00 paid/);
    });

    it('records the mobile money network that paid', async () => {
      mockPaystackService.momoNetworkFromName.mockImplementation((n: string) => (n === 'VOD' ? 'TELECEL' : null));
      await send({
        event: 'charge.success',
        data: paid({ channel: 'mobile_money', authorization: { bank: 'VOD', mobile_money_number: '0201234567' } }),
      });
      expect(payment).toMatchObject({ status: 'SUCCESS', method: 'MOMO_VODAFONE', momoNetwork: 'TELECEL', momoPhoneNumber: '0201234567' });
    });

    it('keeps the order open after a declined payment, so the buyer can try again', async () => {
      await send({ event: 'charge.failed', data: { reference: REF, gateway_response: 'Insufficient funds' } });
      expect(payment).toMatchObject({ status: 'FAILED', failureReason: 'Insufficient funds' });
      expect(orderStatus).toBe('PAYMENT_PENDING');
      expect(closeUnpaidOrder).not.toHaveBeenCalled();
    });

    it('never lets a late failure undo a payment that went through', async () => {
      payment.status = 'SUCCESS';
      await send({ event: 'charge.failed', data: { reference: REF } });
      expect(payment.status).toBe('SUCCESS');
    });

    it('never turns a refunded payment back into a paid one', async () => {
      payment.status = 'REFUNDED';
      await send({ event: 'charge.success', data: paid() });
      expect(payment.status).toBe('REFUNDED');
      expect(mockPrisma.order.updateMany).not.toHaveBeenCalled();
      expect(sale()).toHaveLength(0);
    });

    it('settles a success for an earlier attempt of the same order', async () => {
      payment.gatewayReference = 'GHM-NEWER-ATTEMPT';
      await send({ event: 'charge.success', data: paid() });
      expect(payment).toMatchObject({ status: 'SUCCESS', gatewayReference: REF });
      expect(orderStatus).toBe('CONFIRMED');
    });

    it('refunds money that arrives after the order was closed, and credits nobody', async () => {
      orderStatus = 'CANCELLED';
      await send({ event: 'charge.success', data: paid() });
      expect(mockPaystackService.createRefund).toHaveBeenCalledWith(REF);
      expect(payment.status).toBe('REFUNDED');
      expect(mockPrisma.refund.create).toHaveBeenCalled();
      expect(sale()).toHaveLength(0);
      expect(emailSellersNewOrder).not.toHaveBeenCalled();
      expect(alerts()).toEqual([]);
    });

    it('raises an alert when the refund of a late payment fails', async () => {
      orderStatus = 'CANCELLED';
      mockPaystackService.createRefund.mockResolvedValue(false);
      await send({ event: 'charge.success', data: paid() });
      expect(payment.status).not.toBe('REFUNDED');
      expect(payment.failureReason).toMatch(/refund failed/i);
      expect(alerts()).toEqual([
        expect.objectContaining({ kind: 'LATE_REFUND_FAILED', reference: REF, paymentId: testPayment.id, amountInPesewas: TOTAL }),
      ]);
    });

    it('asks Paystack to send the event again when handling it fails', async () => {
      mockPrisma.payment.findFirst.mockRejectedValue(new Error('database down'));
      const res = await send({ event: 'charge.success', data: paid() });
      expect(res.status).toBe(500);
    });
  });

  describe('GET /api/payments/paystack/verify/:reference (the return page)', () => {
    it('confirms a payment Paystack reports as paid', async () => {
      mockPaystackService.verifyTransaction.mockResolvedValue({ status: true, data: paid() });
      const res = await request(app).get(`/api/payments/paystack/verify/${REF}`).set('Cookie', getAuthCookie(testUser));
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ status: 'SUCCESS', orderId: testOrder.id, method: 'CARD', canRetry: false });
      expect(orderStatus).toBe('CONFIRMED');
    });

    it('answers from the database once a payment is settled', async () => {
      payment.status = 'SUCCESS';
      const res = await request(app).get(`/api/payments/paystack/verify/${REF}`).set('Cookie', getAuthCookie(testUser));
      expect(res.body.data.status).toBe('SUCCESS');
      expect(mockPaystackService.verifyTransaction).not.toHaveBeenCalled();
    });

    it.each([
      ['abandoned', 'ABANDONED'],
      ['ongoing', 'PENDING'],
      ['failed', 'FAILED'],
    ])('reports a %s payment as %s, and that the buyer can try again', async (paystackStatus, outcome) => {
      mockPaystackService.verifyTransaction.mockResolvedValue({
        status: true,
        data: paid({ status: paystackStatus, gateway_response: 'Declined' }),
      });
      const res = await request(app).get(`/api/payments/paystack/verify/${REF}`).set('Cookie', getAuthCookie(testUser));
      expect(res.body.data).toMatchObject({ status: outcome, canRetry: true });
    });

    it('waits for the webhook when Paystack can\'t be reached', async () => {
      mockPaystackService.verifyTransaction.mockRejectedValue(new Error('timeout'));
      const res = await request(app).get(`/api/payments/paystack/verify/${REF}`).set('Cookie', getAuthCookie(testUser));
      expect(res.body.data.status).toBe('PENDING');
    });

    it('does not show another customer\'s payment', async () => {
      mockPrisma.payment.findFirst.mockResolvedValue(null);
      const res = await request(app).get(`/api/payments/paystack/verify/${REF}`).set('Cookie', getAuthCookie(testUser));
      expect(res.status).toBe(404);
    });

    it('needs a sign-in', async () => {
      const res = await request(app).get(`/api/payments/paystack/verify/${REF}`);
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/payments/paystack/initialize (paying again)', () => {
    const start = (body: object) =>
      request(app).post('/api/payments/paystack/initialize').set('Cookie', getAuthCookie(testUser)).send(body);

    beforeEach(() => {
      payment.status = 'FAILED';
      mockPaystackService.generateReference.mockReturnValue('GHM-NEW-REF');
      mockPaystackService.verifyTransaction.mockResolvedValue({ status: true, data: paid({ status: 'failed' }) });
      mockPaystackService.initializeTransaction.mockResolvedValue({
        status: true,
        data: { authorization_url: 'https://checkout.paystack.com/abc', access_code: 'abc', reference: 'GHM-NEW-REF' },
      });
    });

    it('starts a new attempt for the order\'s total and sends the buyer back to the shop', async () => {
      const res = await start({ orderId: testOrder.id, channel: 'card' });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ authorizationUrl: 'https://checkout.paystack.com/abc', reference: 'GHM-NEW-REF' });
      expect(mockPaystackService.initializeTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: testOrder.totalInPesewas,
          currency: 'GHS',
          channels: ['card'],
          reference: 'GHM-NEW-REF',
          callback_url: expect.stringMatching(/\/payment\/callback$/),
          metadata: expect.objectContaining({ orderId: testOrder.id }),
        }),
      );
      expect(payment).toMatchObject({ status: 'PROCESSING', gatewayReference: 'GHM-NEW-REF', method: 'CARD', failureReason: null });
    });

    it('settles instead when the last attempt went through after all', async () => {
      mockPaystackService.verifyTransaction.mockResolvedValue({ status: true, data: paid() });
      payment.status = 'PROCESSING';
      const res = await start({ orderId: testOrder.id });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already paid/);
      expect(payment.status).toBe('SUCCESS');
      expect(mockPaystackService.initializeTransaction).not.toHaveBeenCalled();
    });

    it.each([
      ['a paid order', () => (payment.status = 'SUCCESS'), /already paid/],
      ['a closed order', () => (orderStatus = 'CANCELLED'), /closed/],
      ['a pay-on-delivery order', () => (payment.method = 'CASH_ON_DELIVERY'), /paid on delivery/],
    ])('refuses %s', async (_name, arrange, message) => {
      arrange();
      const res = await start({ orderId: testOrder.id });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(message);
    });

    it('explains when Paystack won\'t start the payment', async () => {
      mockPaystackService.initializeTransaction.mockResolvedValue({ status: false, message: 'Invalid key' });
      const res = await start({ orderId: testOrder.id });
      expect(res.status).toBe(502);
      expect(payment.gatewayReference).toBe(REF);
    });
  });

  describe('closing orders that were never paid', () => {
    const now = new Date('2026-12-18T12:00:00Z');
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
    const stale = (initiatedAt: Date) =>
      mockPrisma.order.findMany.mockResolvedValue([
        { id: testOrder.id, payment: { id: payment.id, gatewayReference: REF, gatewayProvider: 'paystack', initiatedAt } },
      ]);

    it('only looks at online payments older than the payment window', async () => {
      mockPrisma.order.findMany.mockResolvedValue([]);
      await paymentService.expireUnpaidOrders(now);
      const { where } = mockPrisma.order.findMany.mock.calls[0][0];
      expect(where.payment.method).toEqual({ not: 'CASH_ON_DELIVERY' });
      expect(where.payment.initiatedAt.lt).toEqual(minutesAgo(PAYMENT_WINDOW_MINUTES));
    });

    it('cancels an abandoned order and releases its stock', async () => {
      stale(minutesAgo(PAYMENT_WINDOW_MINUTES + 5));
      mockPaystackService.verifyTransaction.mockResolvedValue({ status: true, data: paid({ status: 'abandoned' }) });
      await expect(paymentService.expireUnpaidOrders(now)).resolves.toBe(1);
      expect(closeUnpaidOrder).toHaveBeenCalledWith(testOrder.id, 'CANCELLED', 'Not paid in time', expect.anything());
      expect(payment.status).toBe('CANCELLED');
    });

    it('settles an order that was paid after all, instead of cancelling it', async () => {
      stale(minutesAgo(PAYMENT_WINDOW_MINUTES + 5));
      mockPaystackService.verifyTransaction.mockResolvedValue({ status: true, data: paid() });
      await expect(paymentService.expireUnpaidOrders(now)).resolves.toBe(0);
      expect(closeUnpaidOrder).not.toHaveBeenCalled();
      expect(orderStatus).toBe('CONFIRMED');
    });

    it('gives a payment still waiting for approval one more window', async () => {
      mockPaystackService.verifyTransaction.mockResolvedValue({ status: true, data: paid({ status: 'ongoing' }) });
      stale(minutesAgo(PAYMENT_WINDOW_MINUTES + 5));
      await paymentService.expireUnpaidOrders(now);
      expect(closeUnpaidOrder).not.toHaveBeenCalled();

      stale(minutesAgo(2 * PAYMENT_WINDOW_MINUTES + 5));
      await paymentService.expireUnpaidOrders(now);
      expect(closeUnpaidOrder).toHaveBeenCalled();
    });

    it('leaves the order alone when Paystack can\'t be reached', async () => {
      stale(minutesAgo(PAYMENT_WINDOW_MINUTES + 5));
      mockPaystackService.verifyTransaction.mockRejectedValue(new Error('timeout'));
      await expect(paymentService.expireUnpaidOrders(now)).resolves.toBe(0);
      expect(closeUnpaidOrder).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/payments/methods', () => {
    it('offers mobile money, card and pay on delivery', async () => {
      const res = await request(app).get('/api/payments/methods');
      expect(res.body.data.methods.map((m: { id: string }) => m.id)).toEqual(['mobile_money', 'card', 'cash_on_delivery']);
      expect(res.body.data.paymentWindowMinutes).toBe(PAYMENT_WINDOW_MINUTES);
    });

    it('gives the pay-on-delivery rules the admin set', async () => {
      mockPrisma.platformSettings.findUnique.mockResolvedValue({ payOnDeliveryEnabled: true, payOnDeliveryMaxInPesewas: 200_000 });
      const res = await request(app).get('/api/payments/methods');
      expect(res.body.data.payOnDelivery).toEqual({ enabled: true, maxOrderInPesewas: 200_000 });
    });

    it('offers pay on delivery for any total when nothing is set', async () => {
      mockPrisma.platformSettings.findUnique.mockResolvedValue(null);
      const res = await request(app).get('/api/payments/methods');
      expect(res.body.data.payOnDelivery).toEqual({ enabled: true, maxOrderInPesewas: null });
    });
  });
});

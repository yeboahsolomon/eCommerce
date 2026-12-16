/**
 * Seller order cancel / refund – route tests
 * A seller closes their own part of a customer order: the customer is
 * refunded, the seller's earnings are taken back and stock is restored.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {
  mockPrisma,
  mockPaystackService,
  testSeller,
  getAuthCookie,
  resetAllMocks,
} from './test-helpers.js';

vi.mock('../config/database.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

vi.mock('../services/paystack.service.js', () => ({
  paystackService: mockPaystackService,
}));

import sellerRoutes from '../routes/seller.routes.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/seller', sellerRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const PROFILE_ID = testSeller.sellerProfile.id;
const cookie = () => getAuthCookie(testSeller);

const paidPayment = {
  id: 'pay1',
  method: 'CARD',
  status: 'SUCCESS',
  amountInPesewas: 100000,
  gatewayProvider: 'paystack',
  gatewayReference: 'GHM-REF-1',
};

function sellerOrderFixture(overrides: Record<string, unknown> = {}, payment: unknown = paidPayment) {
  return {
    id: 'so1',
    orderId: 'order1',
    sellerId: PROFILE_ID,
    status: 'PROCESSING',
    subtotalInPesewas: 60000,
    discountInPesewas: 0,
    totalInPesewas: 60000,
    payoutAmountInPesewas: 54000,
    platformFeeInPesewas: 6000,
    order: {
      id: 'order1',
      orderNumber: 'GH-1',
      userId: 'buyer1',
      customerPhone: '0241234567',
      shippingPhone: '0241234567',
      shippingFullName: 'Ama Mensah',
      payment,
    },
    seller: { businessName: 'Kwame Yoghurt' },
    ...overrides,
  };
}

describe('Seller order cancel / refund', () => {
  let app: express.Express;

  beforeEach(() => {
    resetAllMocks();
    app = createApp();

    mockPrisma.user.findUnique.mockResolvedValue(testSeller);
    mockPrisma.sellerProfile.findUnique.mockResolvedValue({ id: PROFILE_ID, userId: testSeller.id });
    mockPrisma.$transaction.mockImplementation(async (arg: unknown) =>
      typeof arg === 'function' ? (arg as (tx: typeof mockPrisma) => unknown)(mockPrisma) : Promise.all(arg as unknown[]),
    );

    // Happy-path defaults
    mockPrisma.sellerOrder.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.refund.aggregate
      .mockResolvedValueOnce({ _sum: { amountInPesewas: null } }) // before
      .mockResolvedValueOnce({ _sum: { amountInPesewas: 60000 } }); // after
    mockPrisma.refund.create.mockResolvedValue({ id: 'refund1' });
    mockPrisma.refund.update.mockResolvedValue({});
    mockPaystackService.createRefund.mockResolvedValue(true);
    mockPrisma.orderItem.findMany.mockResolvedValue([
      { productId: 'p1', quantity: 2, returnedQuantity: 0, variantId: null, variant: null, variantName: null, product: { trackInventory: true } },
    ]);
    mockPrisma.product.update.mockResolvedValue({ stockQuantity: 12 });
    mockPrisma.inventoryLog.create.mockResolvedValue({});
    mockPrisma.sellerWallet.findUnique.mockResolvedValue({ id: 'w1', pendingBalance: 54000, currentBalance: 0 });
    mockPrisma.sellerWallet.update.mockResolvedValue({});
    mockPrisma.transaction.create.mockResolvedValue({});
    mockPrisma.payment.update.mockResolvedValue({});
    mockPrisma.sellerOrder.findMany.mockResolvedValue([{ status: 'CANCELLED' }, { status: 'PROCESSING' }]);
    mockPrisma.order.findUniqueOrThrow.mockResolvedValue({ status: 'PROCESSING' });
    mockPrisma.order.update.mockResolvedValue({});
    mockPrisma.notification.create.mockResolvedValue({});
    mockPaystackService.momoNetworkFromPhone.mockReturnValue('MTN');
    mockPaystackService.getMomoProviderCode.mockReturnValue('MPS');
    mockPaystackService.createTransferRecipient.mockResolvedValue({ recipientCode: 'RCP_1', details: {} });
    mockPaystackService.initiateTransfer.mockResolvedValue({ transferCode: 'TRF_1', reference: 'REFUND-1', status: 'pending' });
    mockPaystackService.generateReference.mockReturnValue('REFUND-1');
  });

  it('requires a signed-in user', async () => {
    const res = await request(app).post('/api/seller/orders/so1/cancel').send({ reason: 'Out of stock' });
    expect(res.status).toBe(401);
  });

  it('cancels a paid order: refunds the customer, takes back earnings, restores stock', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(sellerOrderFixture());
    mockPrisma.transaction.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0); // credited, not cleared

    const res = await request(app)
      .post('/api/seller/orders/so1/cancel')
      .set('Cookie', cookie())
      .send({ reason: 'Ran out of stock' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'CANCELLED',
      refund: 'ORIGINAL_PAYMENT',
      refundedInPesewas: 60000,
      restocked: true,
      orderStatus: 'PROCESSING', // another seller's part is still open
    });

    // Claimed from the status it was in
    expect(mockPrisma.sellerOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 'so1', status: 'PROCESSING' },
      data: { status: 'CANCELLED' },
    });
    // Only this seller's part is refunded, through Paystack
    expect(mockPaystackService.createRefund).toHaveBeenCalledWith('GHM-REF-1', 60000);
    // Only this seller's items go back into stock
    expect(mockPrisma.orderItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { orderId: 'order1', sellerOrderId: 'so1' } }),
    );
    expect(mockPrisma.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stockQuantity: { increment: 2 } },
    });
    // Earnings were still pending, so they come out of pending
    expect(mockPrisma.sellerWallet.update).toHaveBeenCalledWith({
      where: { id: 'w1' },
      data: { pendingBalance: { decrement: 54000 }, totalEarned: { decrement: 54000 } },
    });
    expect(mockPrisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'REFUND', amount: -54000, referenceId: 'so1' }),
    });
    expect(mockPrisma.payment.update).toHaveBeenCalledWith({
      where: { id: 'pay1' },
      data: { status: 'PARTIALLY_REFUNDED' },
    });
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
    expect(mockPrisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'buyer1', type: 'ORDER' }),
    });
  });

  it('refunds a delivered order without restocking and closes the whole order', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(
      sellerOrderFixture({ status: 'DELIVERED', totalInPesewas: 100000, payoutAmountInPesewas: 90000 }),
    );
    mockPrisma.refund.aggregate.mockReset();
    mockPrisma.refund.aggregate
      .mockResolvedValueOnce({ _sum: { amountInPesewas: null } })
      .mockResolvedValueOnce({ _sum: { amountInPesewas: 100000 } });
    mockPrisma.sellerWallet.findUnique.mockResolvedValue({ id: 'w1', pendingBalance: 0, currentBalance: 90000 });
    mockPrisma.transaction.count.mockResolvedValueOnce(1).mockResolvedValueOnce(1); // credited and cleared
    mockPrisma.sellerOrder.findMany.mockResolvedValue([{ status: 'REFUNDED' }]);

    const res = await request(app)
      .post('/api/seller/orders/so1/refund')
      .set('Cookie', cookie())
      .send({ reason: 'Item arrived damaged', restock: false });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'REFUNDED', restocked: false, orderStatus: 'REFUNDED' });
    expect(mockPrisma.orderItem.findMany).not.toHaveBeenCalled();
    // Delivered money had moved to the withdrawable balance
    expect(mockPrisma.sellerWallet.update).toHaveBeenCalledWith({
      where: { id: 'w1' },
      data: { currentBalance: { decrement: 90000 }, totalEarned: { decrement: 90000 } },
    });
    expect(mockPrisma.payment.update).toHaveBeenCalledWith({ where: { id: 'pay1' }, data: { status: 'REFUNDED' } });
    expect(mockPrisma.order.update).toHaveBeenCalledWith({ where: { id: 'order1' }, data: { status: 'REFUNDED' } });
  });

  it('releases the claim and changes nothing when Paystack refuses the refund', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(sellerOrderFixture());
    mockPaystackService.createRefund.mockResolvedValue(false);

    const res = await request(app)
      .post('/api/seller/orders/so1/cancel')
      .set('Cookie', cookie())
      .send({ reason: 'Ran out of stock' });

    expect(res.status).toBe(502);
    expect(mockPrisma.refund.update).toHaveBeenCalledWith({ where: { id: 'refund1' }, data: { status: 'FAILED' } });
    expect(mockPrisma.sellerOrder.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'so1', status: 'CANCELLED' },
      data: { status: 'PROCESSING' },
    });
    expect(mockPrisma.product.update).not.toHaveBeenCalled();
    expect(mockPrisma.sellerWallet.update).not.toHaveBeenCalled();
    expect(mockPrisma.notification.create).not.toHaveBeenCalled();
  });

  it('does nothing when the order was changed at the same moment (double click)', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(sellerOrderFixture());
    mockPrisma.sellerOrder.updateMany.mockResolvedValue({ count: 0 });

    const res = await request(app)
      .post('/api/seller/orders/so1/cancel')
      .set('Cookie', cookie())
      .send({ reason: 'Ran out of stock' });

    expect(res.status).toBe(409);
    expect(mockPaystackService.createRefund).not.toHaveBeenCalled();
    expect(mockPrisma.refund.create).not.toHaveBeenCalled();
  });

  it('cancels a cash-on-delivery order without a refund', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(
      sellerOrderFixture({ status: 'PENDING' }, { ...paidPayment, method: 'CASH_ON_DELIVERY', status: 'PENDING' }),
    );

    const res = await request(app)
      .post('/api/seller/orders/so1/cancel')
      .set('Cookie', cookie())
      .send({ reason: 'Cannot deliver to this area' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ refund: 'NONE', refundedInPesewas: 0, restocked: true });
    expect(mockPaystackService.createRefund).not.toHaveBeenCalled();
    expect(mockPrisma.sellerWallet.update).not.toHaveBeenCalled();
    expect(mockPrisma.product.update).toHaveBeenCalled();
  });

  it('refunds a direct MoMo payment to the number that paid', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(
      sellerOrderFixture({}, { ...paidPayment, gatewayProvider: 'mtn_momo', momoPhoneNumber: '233551112222', momoNetwork: 'MTN' }),
    );
    mockPrisma.transaction.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    const res = await request(app)
      .post('/api/seller/orders/so1/cancel')
      .set('Cookie', cookie())
      .send({ reason: 'Ran out of stock' });

    expect(res.status).toBe(200);
    expect(res.body.data.refund).toBe('MOBILE_MONEY');
    expect(mockPaystackService.createRefund).not.toHaveBeenCalled();
    expect(mockPaystackService.createTransferRecipient).toHaveBeenCalledWith({
      name: 'Ama Mensah',
      accountNumber: '0551112222',
      bankCode: 'MPS',
      type: 'mobile_money',
    });
    expect(mockPaystackService.initiateTransfer).toHaveBeenCalledWith(
      expect.objectContaining({ amountInPesewas: 60000, recipientCode: 'RCP_1' }),
    );
    expect(mockPrisma.refund.update).toHaveBeenCalledWith({
      where: { id: 'refund1' },
      data: expect.objectContaining({ status: 'SUCCESS', gatewayReference: 'REFUND-1' }),
    });
  });

  it('refunds a delivered cash order to the customer\'s MoMo and charges the seller, returning the fee', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(
      sellerOrderFixture({ status: 'DELIVERED' }, { ...paidPayment, method: 'CASH_ON_DELIVERY', status: 'PENDING', gatewayProvider: null }),
    );
    mockPrisma.sellerWallet.findUnique.mockResolvedValue({ id: 'w1', pendingBalance: 0, currentBalance: 10000 });
    mockPrisma.transaction.count.mockResolvedValueOnce(1); // fee was charged on delivery

    const res = await request(app)
      .post('/api/seller/orders/so1/refund')
      .set('Cookie', cookie())
      .send({ reason: 'Wrong size', restock: true });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ refund: 'MOBILE_MONEY', refundedInPesewas: 60000 });
    expect(mockPaystackService.momoNetworkFromPhone).toHaveBeenCalledWith('0241234567');
    expect(mockPaystackService.initiateTransfer).toHaveBeenCalledWith(expect.objectContaining({ amountInPesewas: 60000 }));
    // Seller kept the ₵600 cash: charged ₵600, ₵60 fee given back
    expect(mockPrisma.sellerWallet.update).toHaveBeenCalledWith({
      where: { id: 'w1' },
      data: { currentBalance: { decrement: 54000 } },
    });
    expect(mockPrisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'COMMISSION', amount: 6000, referenceId: 'so1' }),
    });
  });

  it('refuses a cash refund when the customer number is not mobile money', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(
      sellerOrderFixture({ status: 'DELIVERED' }, { ...paidPayment, method: 'CASH_ON_DELIVERY', status: 'PENDING' }),
    );
    mockPaystackService.momoNetworkFromPhone.mockReturnValue(null);

    const res = await request(app)
      .post('/api/seller/orders/so1/refund')
      .set('Cookie', cookie())
      .send({ reason: 'Wrong size' });

    expect(res.status).toBe(409);
    expect(mockPrisma.sellerOrder.updateMany).not.toHaveBeenCalled();
    expect(mockPaystackService.initiateTransfer).not.toHaveBeenCalled();
  });

  it('refuses to cancel an order that has shipped', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(sellerOrderFixture({ status: 'SHIPPED' }));

    const res = await request(app)
      .post('/api/seller/orders/so1/cancel')
      .set('Cookie', cookie())
      .send({ reason: 'Changed my mind' });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Refund it instead/);
    expect(mockPrisma.sellerOrder.updateMany).not.toHaveBeenCalled();
  });

  it('refuses while the customer has not finished paying online', async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(
      sellerOrderFixture({ status: 'PENDING' }, { ...paidPayment, status: 'PROCESSING' }),
    );

    const res = await request(app)
      .post('/api/seller/orders/so1/cancel')
      .set('Cookie', cookie())
      .send({ reason: 'Out of stock' });

    expect(res.status).toBe(409);
    expect(mockPrisma.sellerOrder.updateMany).not.toHaveBeenCalled();
  });

  it("hides other sellers' orders", async () => {
    mockPrisma.sellerOrder.findUnique.mockResolvedValue(sellerOrderFixture({ sellerId: 'someone-else' }));

    const res = await request(app)
      .post('/api/seller/orders/so1/cancel')
      .set('Cookie', cookie())
      .send({ reason: 'Out of stock' });

    expect(res.status).toBe(404);
  });

  it('requires a reason', async () => {
    const res = await request(app).post('/api/seller/orders/so1/refund').set('Cookie', cookie()).send({ reason: ' ' });
    expect(res.status).toBe(400);
    expect(mockPrisma.sellerOrder.findUnique).not.toHaveBeenCalled();
  });

  describe('status updates', () => {
    it('sends cancellations to the cancel action', async () => {
      const res = await request(app)
        .patch('/api/seller/orders/so1/status')
        .set('Cookie', cookie())
        .send({ status: 'CANCELLED' });
      expect(res.status).toBe(400);
      expect(mockPrisma.sellerOrder.updateMany).not.toHaveBeenCalled();
    });

    it('only moves one step forward', async () => {
      mockPrisma.sellerOrder.findUnique.mockResolvedValue({ id: 'so1', sellerId: PROFILE_ID, status: 'PENDING' });
      const res = await request(app)
        .patch('/api/seller/orders/so1/status')
        .set('Cookie', cookie())
        .send({ status: 'DELIVERED' });
      expect(res.status).toBe(409);
      expect(mockPrisma.sellerOrder.updateMany).not.toHaveBeenCalled();
    });

    it('moves paid-online earnings to the available balance on delivery', async () => {
      mockPrisma.sellerOrder.findUnique.mockResolvedValue({ id: 'so1', sellerId: PROFILE_ID, status: 'SHIPPED', order: { status: 'SHIPPED' } });
      mockPrisma.sellerOrder.findUniqueOrThrow.mockResolvedValue({
        ...sellerOrderFixture({ status: 'DELIVERED' }),
      });
      mockPrisma.sellerWallet.findUnique.mockResolvedValue({ id: 'w1', pendingBalance: 54000, currentBalance: 0 });
      mockPrisma.transaction.count.mockResolvedValueOnce(1); // SALE credit exists

      const res = await request(app)
        .patch('/api/seller/orders/so1/status')
        .set('Cookie', cookie())
        .send({ status: 'DELIVERED' });

      expect(res.status).toBe(200);
      expect(mockPrisma.sellerWallet.update).toHaveBeenCalledWith({
        where: { id: 'w1' },
        data: { pendingBalance: { decrement: 54000 }, currentBalance: { increment: 54000 } },
      });
    });

    it('charges the platform fee, not a payout, when a cash order is delivered', async () => {
      mockPrisma.sellerOrder.findUnique.mockResolvedValue({ id: 'so1', sellerId: PROFILE_ID, status: 'SHIPPED', order: { status: 'SHIPPED' } });
      mockPrisma.sellerOrder.findUniqueOrThrow.mockResolvedValue(sellerOrderFixture({ status: 'DELIVERED' }));
      mockPrisma.sellerWallet.findUnique.mockResolvedValue({ id: 'w1', pendingBalance: 0, currentBalance: 0 });
      mockPrisma.transaction.count.mockResolvedValueOnce(0); // nothing credited: cash order
      mockPrisma.payment.findUnique.mockResolvedValue({ method: 'CASH_ON_DELIVERY' });

      const res = await request(app)
        .patch('/api/seller/orders/so1/status')
        .set('Cookie', cookie())
        .send({ status: 'DELIVERED' });

      expect(res.status).toBe(200);
      expect(mockPrisma.sellerWallet.update).toHaveBeenCalledTimes(1);
      expect(mockPrisma.sellerWallet.update).toHaveBeenCalledWith({
        where: { id: 'w1' },
        data: { currentBalance: { decrement: 6000 } },
      });
      expect(mockPrisma.transaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ type: 'COMMISSION', amount: -6000, referenceId: 'so1' }),
      });
    });

    it("doesn't release earnings twice when Delivered is sent twice at once", async () => {
      mockPrisma.sellerOrder.findUnique.mockResolvedValue({ id: 'so1', sellerId: PROFILE_ID, status: 'SHIPPED', order: { status: 'SHIPPED' } });
      mockPrisma.sellerOrder.updateMany.mockResolvedValue({ count: 0 }); // the other request won

      const res = await request(app)
        .patch('/api/seller/orders/so1/status')
        .set('Cookie', cookie())
        .send({ status: 'DELIVERED' });
      expect(res.status).toBe(409);
      expect(mockPrisma.sellerWallet.update).not.toHaveBeenCalled();
    });
  });
});

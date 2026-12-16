/**
 * A payment is settled once, however many times Paystack or the buyer's
 * browser reports it. Anything else credits the sellers' wallets again.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockPrisma, mockPaystackService, testOrder, testPayment, testUser, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
vi.mock('../services/paystack.service.js', () => ({ paystackService: mockPaystackService }));

import { paymentService } from '../services/payment.service.js';

const REF = testPayment.gatewayReference;
let status: string;

describe('settling a Paystack payment', () => {
  beforeEach(() => {
    resetAllMocks();
    status = 'PROCESSING';
    mockPaystackService.verifyTransaction.mockResolvedValue({ data: { status: 'success', channel: 'card' } });
    mockPrisma.payment.findFirst.mockImplementation(async () => ({ ...testPayment, status, order: testPayment.order }));
    // The database only changes a payment whose status still matches the guard.
    mockPrisma.payment.updateMany.mockImplementation(async ({ where, data }: any) => {
      if (where.status?.notIn?.includes(status)) return { count: 0 };
      status = data.status;
      return { count: 1 };
    });
    mockPrisma.payment.update.mockImplementation(async ({ data }: any) => {
      status = data.status;
      return {};
    });
    mockPrisma.$transaction.mockImplementation(async (arg: any) =>
      typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg));
    mockPrisma.order.findUnique.mockResolvedValue({
      ...testOrder,
      sellerOrders: [{ id: 'so1', payoutAmountInPesewas: 9500, seller: { wallet: { id: 'w1', pendingBalance: 0 } } }],
    });
  });

  it('credits the seller once when the callback page is reloaded', async () => {
    for (let i = 0; i < 3; i++) {
      const result = await paymentService.verifyPaystackPayment(REF, testUser.id);
      expect(result.status).toBe('SUCCESS');
    }
    await vi.waitFor(() => expect(mockPrisma.sellerWallet.update).toHaveBeenCalled());
    expect(mockPrisma.sellerWallet.update).toHaveBeenCalledTimes(1);
  });

  it('credits the seller once when the webhook and the callback both arrive', async () => {
    await paymentService.handlePaystackWebhook({ event: 'charge.success', data: { reference: REF, channel: 'card' } });
    await paymentService.verifyPaystackPayment(REF, testUser.id);
    expect(mockPrisma.sellerWallet.update).toHaveBeenCalledTimes(1);
  });

  it('never turns a refunded payment back into a paid one', async () => {
    status = 'REFUNDED';
    await paymentService.verifyPaystackPayment(REF, testUser.id);
    await paymentService.handlePaystackWebhook({ event: 'charge.success', data: { reference: REF } });
    expect(status).toBe('REFUNDED');
    expect(mockPrisma.order.update).not.toHaveBeenCalled();
    expect(mockPrisma.sellerWallet.update).not.toHaveBeenCalled();
  });
});

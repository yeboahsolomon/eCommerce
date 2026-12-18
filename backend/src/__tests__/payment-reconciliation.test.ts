/** The daily check of our payments against Paystack's records. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockPrisma, resetAllMocks } from './test-helpers.js';

const { paystack, applyPaystackTransaction, raisePaymentAlert } = vi.hoisted(() => ({
  paystack: { isLive: true, listTransactions: vi.fn(), verifyTransaction: vi.fn() },
  applyPaystackTransaction: vi.fn(),
  raisePaymentAlert: vi.fn(),
}));

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
vi.mock('../services/paystack.service.js', () => ({ paystackService: paystack }));
vi.mock('../services/payment.service.js', () => ({
  paymentService: { applyPaystackTransaction },
  SETTLED_PAYMENT_STATUSES: ['SUCCESS', 'REFUNDED', 'PARTIALLY_REFUNDED'],
}));
vi.mock('../services/payment-alerts.service.js', () => ({ raisePaymentAlert }));

import { previousDay, reconcileWithPaystack } from '../services/payment-reconciliation.service.js';

const day = { from: new Date('2026-12-17T00:00:00Z'), to: new Date('2026-12-18T00:00:00Z') };
const success = (reference: string) => ({ status: 'success', reference, amount: 5000, currency: 'GHS' });

/** Our payments, by reference */
let statuses: Record<string, string>;

describe('reconcileWithPaystack', () => {
  beforeEach(() => {
    resetAllMocks();
    paystack.isLive = true;
    paystack.listTransactions.mockReset();
    paystack.verifyTransaction.mockReset();
    applyPaystackTransaction.mockReset();
    raisePaymentAlert.mockReset();
    statuses = {};
    mockPrisma.payment.findFirst.mockImplementation(async ({ where }: any) =>
      statuses[where.gatewayReference] ? { status: statuses[where.gatewayReference] } : null);
    mockPrisma.payment.findMany.mockResolvedValue([]);
    // Settling marks the payment paid, as the real one does
    applyPaystackTransaction.mockImplementation(async (t: { reference: string }) => {
      if (statuses[t.reference]) statuses[t.reference] = 'SUCCESS';
      return 'SUCCESS';
    });
  });

  it('checks yesterday, midnight to midnight', () => {
    expect(previousDay(new Date('2026-12-18T02:30:00Z'))).toEqual(day);
  });

  it('does nothing with simulated payments', async () => {
    paystack.isLive = false;
    expect(await reconcileWithPaystack(day)).toMatchObject({ skipped: 'no-keys' });
    expect(paystack.listTransactions).not.toHaveBeenCalled();
  });

  it('settles payments whose webhook never came, and reads every page', async () => {
    statuses = { 'GHM-SEEN': 'SUCCESS', 'GHM-MISSED': 'PROCESSING' };
    paystack.listTransactions
      .mockResolvedValueOnce({ transactions: [success('GHM-SEEN')], pageCount: 2 })
      .mockResolvedValueOnce({ transactions: [success('GHM-MISSED')], pageCount: 2 });
    const report = await reconcileWithPaystack(day);
    expect(paystack.listTransactions).toHaveBeenCalledTimes(2);
    expect(applyPaystackTransaction).toHaveBeenCalledTimes(2);
    expect(report).toMatchObject({ checked: 2, settledNow: 1, missingAtPaystack: 0 });
  });

  it('raises an alert for a payment we marked paid that Paystack says was not', async () => {
    paystack.listTransactions.mockResolvedValue({ transactions: [], pageCount: 1 });
    mockPrisma.payment.findMany.mockResolvedValue([
      { id: 'p1', gatewayReference: 'GHM-FAILED', amountInPesewas: 5000, orderId: 'o1', order: { orderNumber: 'GM-1' } },
      { id: 'p2', gatewayReference: 'GHM-JUST-AFTER-MIDNIGHT', amountInPesewas: 7000, orderId: 'o2', order: { orderNumber: 'GM-2' } },
      { id: 'p3', gatewayReference: 'GHM-UNREACHABLE', amountInPesewas: 7000, orderId: 'o3', order: { orderNumber: 'GM-3' } },
      { id: 'p4', gatewayReference: 'GHM-SERVER-ERROR', amountInPesewas: 7000, orderId: 'o4', order: { orderNumber: 'GM-4' } },
    ]);
    paystack.verifyTransaction.mockImplementation(async (reference: string) => {
      if (reference === 'GHM-FAILED') return { status: true, data: { status: 'failed' } };
      if (reference === 'GHM-JUST-AFTER-MIDNIGHT') return { status: true, data: { status: 'success' } };
      if (reference === 'GHM-SERVER-ERROR') return { status: false, message: 'Something went wrong' };
      throw new Error('timeout');
    });

    const report = await reconcileWithPaystack(day);
    expect(report.missingAtPaystack).toBe(1);
    expect(raisePaymentAlert).toHaveBeenCalledTimes(1);
    expect(raisePaymentAlert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'MISSING_AT_PAYSTACK', reference: 'GHM-FAILED', orderNumber: 'GM-1' }),
    );
  });

  it('only looks at our Paystack payments marked paid in the period', async () => {
    paystack.listTransactions.mockResolvedValue({ transactions: [], pageCount: 1 });
    await reconcileWithPaystack(day);
    expect(mockPrisma.payment.findMany.mock.calls[0][0].where).toEqual({
      gatewayProvider: 'paystack', status: 'SUCCESS', confirmedAt: { gte: day.from, lt: day.to },
    });
  });

  it('stops when Paystack cannot be asked, instead of reporting everything missing', async () => {
    paystack.listTransactions.mockRejectedValue(new Error('Paystack transaction list failed: 500'));
    mockPrisma.payment.findMany.mockResolvedValue([{ id: 'p1', gatewayReference: 'GHM-1', order: { orderNumber: 'GM-1' } }]);
    await expect(reconcileWithPaystack(day)).rejects.toThrow();
    expect(raisePaymentAlert).not.toHaveBeenCalled();
  });
});

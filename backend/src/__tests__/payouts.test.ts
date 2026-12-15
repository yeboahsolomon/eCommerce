/**
 * Seller payouts: money leaves once, and comes back when it didn't arrive.
 * The payout and the wallet are kept in memory so the order of steps is real.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {
  mockPrisma,
  mockPaystackService,
  testUser,
  getAuthCookie,
  getAdminCookie,
  resetAllMocks,
} from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
vi.mock('../services/paystack.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/paystack.service.js')>()),
  paystackService: mockPaystackService,
}));

import payoutRoutes from '../routes/payout.routes.js';
import { payoutService } from '../services/payout.service.js';
import { PaystackRejectedError } from '../services/paystack.service.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

type Where = Record<string, unknown>;
let payout: Record<string, unknown> & { status: string; amount: number; transactionReference: string | null };
let wallet: { id: string; sellerId: string; currentBalance: number; totalWithdrawn: number };

/** Applies Prisma's `{ increment }` / `{ decrement }` and plain values. */
function apply(row: Record<string, unknown>, data: Record<string, unknown>) {
  for (const [key, value] of Object.entries(data)) {
    const change = value as { increment?: number; decrement?: number } | null;
    if (change && typeof change === 'object' && (change.increment ?? change.decrement) !== undefined) {
      row[key] = (row[key] as number) + (change.increment ?? 0) - (change.decrement ?? 0);
    } else if (value !== undefined) {
      row[key] = value;
    }
  }
}

function statusMatches(where: Where) {
  const status = where.status as string | { in: string[] };
  return typeof status === 'string' ? payout.status === status : status.in.includes(payout.status);
}

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/payouts', payoutRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

const approve = () => request(app).post('/api/payouts/po1/approve').set('Cookie', getAdminCookie()).send({});
const cancel = () => request(app).post('/api/payouts/po1/cancel').set('Cookie', getAdminCookie()).send({});

describe('Payouts', () => {
  beforeEach(() => {
    resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    payout = {
      id: 'po1',
      sellerId: 'seller1',
      amount: 20_000,
      status: 'PENDING',
      destinationNumber: '0241234567',
      destinationNetwork: 'MTN',
      destinationName: 'Kwame Asante',
      transactionReference: null,
      seller: { businessName: "Kwame's Palace" },
    };
    wallet = { id: 'w1', sellerId: 'seller1', currentBalance: 50_000, totalWithdrawn: 0 };

    mockPrisma.superAdmin.findUnique.mockResolvedValue({
      id: 'cltest00000000superadmin', name: 'Admin', email: 'superadmin@test.com', isActive: true,
    });
    mockPrisma.$transaction.mockImplementation(async (work: (tx: typeof mockPrisma) => unknown) => {
      const before = { payout: { ...payout }, wallet: { ...wallet } };
      try {
        return await work(mockPrisma);
      } catch (error) {
        payout = before.payout as typeof payout; // roll back
        wallet = before.wallet;
        throw error;
      }
    });
    mockPrisma.payout.findUnique.mockImplementation(async () => ({ ...payout }));
    mockPrisma.payout.findUniqueOrThrow.mockImplementation(async () => ({ ...payout }));
    mockPrisma.payout.findFirst.mockImplementation(async ({ where }: { where: { transactionReference: { in: string[] } } }) =>
      payout.transactionReference && where.transactionReference.in.includes(payout.transactionReference) ? { id: 'po1' } : null);
    mockPrisma.payout.update.mockImplementation(async ({ data }: { data: Where }) => { apply(payout, data); return { ...payout }; });
    mockPrisma.payout.updateMany.mockImplementation(async ({ where, data }: { where: Where; data: Where }) => {
      if (!statusMatches(where)) return { count: 0 };
      apply(payout, data);
      return { count: 1 };
    });
    mockPrisma.sellerWallet.findUniqueOrThrow.mockImplementation(async () => ({ ...wallet }));
    mockPrisma.sellerWallet.update.mockImplementation(async ({ data }: { data: Where }) => { apply(wallet, data); return { ...wallet }; });
    mockPrisma.sellerWallet.updateMany.mockImplementation(
      async ({ where, data }: { where: { currentBalance: { gte: number } }; data: Where }) => {
        if (wallet.currentBalance < where.currentBalance.gte) return { count: 0 };
        apply(wallet, data);
        return { count: 1 };
      });
    mockPrisma.transaction.create.mockResolvedValue({});

    mockPaystackService.getMomoProviderCode.mockReturnValue('MTN');
    mockPaystackService.createTransferRecipient.mockResolvedValue({ recipientCode: 'RCP_1', details: {} });
    mockPaystackService.initiateTransfer.mockResolvedValue({ transferCode: 'TRF_1', reference: 'x', status: 'pending' });
  });

  it('debits the wallet and saves the reference before sending', async () => {
    mockPaystackService.initiateTransfer.mockImplementation(async ({ reference }: { reference: string }) => {
      expect(payout.status).toBe('PROCESSING');
      expect(payout.transactionReference).toBe(reference);
      expect(wallet.currentBalance).toBe(30_000);
      return { transferCode: 'TRF_1', reference, status: 'pending' };
    });
    const res = await approve();
    expect(res.status).toBe(200);
    expect(mockPaystackService.initiateTransfer).toHaveBeenCalledTimes(1);
  });

  it('sends the money once when approved twice at the same moment', async () => {
    const [a, b] = await Promise.all([approve(), approve()]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(mockPaystackService.initiateTransfer).toHaveBeenCalledTimes(1);
    expect(wallet.currentBalance).toBe(30_000);
  });

  it('sends nothing when the balance is too low', async () => {
    wallet.currentBalance = 10_000;
    const res = await approve();
    expect(res.status).toBe(400);
    expect(payout.status).toBe('PENDING');
    expect(mockPaystackService.initiateTransfer).not.toHaveBeenCalled();
  });

  it('puts everything back when Paystack refuses', async () => {
    mockPaystackService.initiateTransfer.mockRejectedValue(new PaystackRejectedError('Your balance is not enough'));
    const res = await approve();
    expect(res.status).toBe(502);
    expect(res.body.message ?? res.body.error).not.toContain('balance is not enough');
    expect(payout.status).toBe('PENDING');
    expect(wallet).toMatchObject({ currentBalance: 50_000, totalWithdrawn: 0 });
  });

  it('keeps it processing, and unsendable, when Paystack gives no answer', async () => {
    mockPaystackService.initiateTransfer.mockRejectedValue(new Error('fetch failed'));
    expect((await approve()).status).toBe(502);
    expect(payout.status).toBe('PROCESSING');
    expect(wallet.currentBalance).toBe(30_000);

    expect((await approve()).status).toBe(409);
    expect((await cancel()).status).toBe(409);
    expect(mockPaystackService.initiateTransfer).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending payout without touching the wallet', async () => {
    expect((await cancel()).status).toBe(200);
    expect(payout.status).toBe('CANCELLED');
    expect(wallet.currentBalance).toBe(50_000);
  });

  it('refuses people who are not signed in as an admin', async () => {
    const res = await request(app).post('/api/payouts/po1/approve').set('Cookie', getAuthCookie(testUser)).send({});
    expect(res.status).toBe(401);
    expect(payout.status).toBe('PENDING');
  });

  describe('what Paystack reports later', () => {
    beforeEach(() => approve().then(() => undefined));

    it('marks it paid', async () => {
      await payoutService.settle([payout.transactionReference!, 'TRF_1'], 'success');
      expect(payout.status).toBe('PAID');
      expect(wallet.currentBalance).toBe(30_000);
    });

    it('returns a failed transfer to the wallet once, however often it is reported', async () => {
      const reference = payout.transactionReference!;
      await payoutService.settle([reference], 'failed');
      await payoutService.settle([reference], 'failed');
      expect(payout.status).toBe('FAILED');
      expect(wallet).toMatchObject({ currentBalance: 50_000, totalWithdrawn: 0 });
    });

    it('returns a transfer reversed after it succeeded', async () => {
      const reference = payout.transactionReference!;
      await payoutService.settle([reference], 'success');
      await payoutService.settle([reference], 'reversed');
      expect(payout.status).toBe('FAILED');
      expect(wallet.currentBalance).toBe(50_000);
    });

    it('ignores transfers that are not payouts', async () => {
      await payoutService.settle(['some-refund', undefined], 'failed');
      expect(payout.status).toBe('PROCESSING');
    });
  });
});

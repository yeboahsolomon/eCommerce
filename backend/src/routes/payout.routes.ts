import { Router, Request, Response } from 'express';
import { prisma } from '../config/database.js';
import { Prisma, PayoutStatus } from '@prisma/client';
import { authMiddleware, requireSeller } from '../middleware/auth.middleware.js';
import { requireSuperAdmin } from '../middleware/admin-auth.middleware.js';
import { paystackService } from '../services/paystack.service.js';
import { z } from 'zod';
import { validate } from '../middleware/validate.middleware.js';
import { logAction } from '../middleware/adminLogger.js';
import { payoutService } from '../services/payout.service.js';
import { payoutAccountVerified, payoutsAllowedFrom } from '../services/seller.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { queryOneOf, queryPage } from '../utils/query-params.js';

const router = Router();

// ==================== VALIDATION ====================

const requestPayoutSchema = z.object({
  amount: z.number().int().min(5000, 'Minimum payout is ₵50 (5000 pesewas)'),
});

// ==================== SELLER: REQUEST PAYOUT ====================

router.post(
  '/request',
  authMiddleware,
  requireSeller,
  validate(requestPayoutSchema),
  async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { amount } = req.body;

      // Get seller profile and wallet
      const seller = await prisma.sellerProfile.findFirst({
        where: { userId },
        include: { wallet: true },
      });

      if (!seller || !seller.wallet) {
        return res.status(404).json({ success: false, message: 'Seller profile or wallet not found' });
      }

      // Only ever to the account saved in Settings, which takes the owner's password to change.
      const { mobileMoneyNumber, mobileMoneyProvider } = seller;
      if (!mobileMoneyNumber || !mobileMoneyProvider) {
        return res.status(400).json({ success: false, message: 'Add your mobile money account in Settings before requesting a payout.' });
      }

      // A changed account waits a day, so a stolen login can't send the wallet elsewhere at once
      const allowedFrom = payoutsAllowedFrom(seller.payoutAccountChangedAt);
      if (allowedFrom) {
        const when = allowedFrom.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Accra' });
        return res.status(400).json({
          success: false,
          message: `Your payout account changed recently. For your safety, payouts to it can be requested from ${when}.`,
          data: { allowedFrom: allowedFrom.toISOString() },
        });
      }

      // Check available balance
      if (seller.wallet.currentBalance < amount) {
        return res.status(400).json({
          success: false,
          message: `Insufficient balance. Available: ₵${(seller.wallet.currentBalance / 100).toFixed(2)}`,
        });
      }

      // Check for pending payouts
      const pendingPayout = await prisma.payout.findFirst({
        where: { sellerId: seller.id, status: { in: ['PENDING', 'PROCESSING'] } },
      });

      if (pendingPayout) {
        return res.status(400).json({
          success: false,
          message: 'You already have a pending payout request. Please wait for it to be processed.',
        });
      }

      // Create payout request
      const payout = await prisma.payout.create({
        data: {
          sellerId: seller.id,
          amount, // In pesewas
          status: 'PENDING',
          destinationType: 'MOMO',
          destinationNumber: mobileMoneyNumber,
          destinationNetwork: mobileMoneyProvider,
          destinationName: seller.mobileMoneyName || seller.businessName,
          destinationVerified: payoutAccountVerified(seller),
        },
      });

      res.json({
        success: true,
        message: 'Payout request submitted. Admin will review and approve.',
        data: {
          payoutId: payout.id,
          amount: amount / 100,
          destination: `${paystackService.getProviderDisplayName(mobileMoneyProvider)} - ${mobileMoneyNumber}`,
          status: payout.status,
        },
      });
    } catch (error: any) {
      console.error('Payout request error:', error);
      res.status(500).json({ success: false, message: 'Failed to submit payout request' });
    }
  }
);

// ==================== SELLER: PAYOUT HISTORY ====================

router.get('/', authMiddleware, requireSeller, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 10, 50);
    const status = req.query.status as string;

    const seller = await prisma.sellerProfile.findFirst({
      where: { userId },
      include: { wallet: true },
    });

    if (!seller) {
      return res.status(404).json({ success: false, message: 'Seller profile not found' });
    }

    const where: any = { sellerId: seller.id };
    if (status) where.status = status.toUpperCase();

    const [payouts, total] = await Promise.all([
      prisma.payout.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: (page - 1) * limit,
      }),
      prisma.payout.count({ where }),
    ]);

    res.json({
      success: true,
      data: {
        wallet: {
          currentBalance: (seller.wallet?.currentBalance || 0) / 100,
          pendingBalance: (seller.wallet?.pendingBalance || 0) / 100,
          totalEarned: (seller.wallet?.totalEarned || 0) / 100,
          totalWithdrawn: (seller.wallet?.totalWithdrawn || 0) / 100,
        },
        // When a changed payout account may be paid to (null: it may now)
        payoutsAllowedFrom: payoutsAllowedFrom(seller.payoutAccountChangedAt)?.toISOString() ?? null,
        payouts: payouts.map((p) => ({
          id: p.id,
          amount: p.amount / 100,
          status: p.status,
          destinationType: p.destinationType,
          destinationNumber: p.destinationNumber,
          destinationNetwork: p.destinationNetwork,
          destinationName: p.destinationName,
          destinationVerified: p.destinationVerified,
          processedAt: p.processedAt,
          notes: p.notes,
          createdAt: p.createdAt,
        })),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to get payouts' });
  }
});

// ==================== ADMIN: LIST ALL PAYOUTS ====================

router.get('/admin/all', requireSuperAdmin, asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req, { maxLimit: 50 });
  const where: Prisma.PayoutWhereInput = { status: queryOneOf(req.query.status, Object.values(PayoutStatus)) };

  const [payouts, total] = await Promise.all([
    prisma.payout.findMany({
      where,
      include: {
        seller: {
          include: {
            user: { select: { firstName: true, lastName: true, email: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: (page - 1) * limit,
    }),
    prisma.payout.count({ where }),
  ]);

  res.json({
    success: true,
    data: {
      payouts: payouts.map((p) => ({
        id: p.id,
        amount: p.amount / 100,
        status: p.status,
        sellerName: `${p.seller.user.firstName} ${p.seller.user.lastName}`,
        sellerEmail: p.seller.user.email,
        businessName: p.seller.businessName,
        destinationType: p.destinationType,
        destinationNumber: p.destinationNumber,
        destinationNetwork: p.destinationNetwork,
        destinationName: p.destinationName,
        destinationVerified: p.destinationVerified,
        transactionReference: p.transactionReference,
        processedAt: p.processedAt,
        notes: p.notes,
        createdAt: p.createdAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    },
  });
}));

// ==================== ADMIN: APPROVE / CANCEL ====================

router.post('/:id/approve', requireSuperAdmin, asyncHandler(async (req, res) => {
  const result = await payoutService.approve(req.params.id);
  logAction(req, 'APPROVE_PAYOUT', 'payout', req.params.id, { amountInPesewas: result.amount, reference: result.reference });
  res.json({ success: true, message: 'Payout approved and transfer initiated', data: result });
}));

router.post(
  '/:id/cancel',
  requireSuperAdmin,
  validate(z.object({ reason: z.string().trim().max(500).optional() })),
  asyncHandler(async (req, res) => {
    const reason = req.body.reason || 'Cancelled by admin';
    await payoutService.cancel(req.params.id, reason);
    logAction(req, 'CANCEL_PAYOUT', 'payout', req.params.id, { reason });
    res.json({ success: true, message: 'Payout cancelled' });
  }),
);

export default router;

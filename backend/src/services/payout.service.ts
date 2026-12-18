import { randomBytes } from 'crypto';
import prisma from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { paystackService, PaystackRejectedError } from './paystack.service.js';
import { platformName } from './branding.service.js';

// ─────────────────────────────────────────────────────────────
// Seller payouts: money leaving the platform.
//
// The payout is claimed and the wallet debited *before* Paystack is asked to
// send anything, so two clicks (or two admins) can never pay twice. Our own
// reference is saved first too, so Paystack's webhook always finds the payout.
// ─────────────────────────────────────────────────────────────

/** Undo a debit: the payout gets `status` and the seller their money back. */
async function returnToWallet(
  payoutId: string,
  from: ('PROCESSING' | 'PAID')[],
  to: 'PENDING' | 'FAILED',
  reason: string,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.payout.updateMany({
      where: { id: payoutId, status: { in: from } },
      data: { status: to, notes: reason, ...(to === 'PENDING' ? { transactionReference: null, processedAt: null } : {}) },
    });
    if (count === 0) return false; // already handled

    const payout = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
    const wallet = await tx.sellerWallet.update({
      where: { sellerId: payout.sellerId },
      data: { currentBalance: { increment: payout.amount }, totalWithdrawn: { decrement: payout.amount } },
    });
    await tx.transaction.create({
      data: {
        walletId: wallet.id,
        type: 'ADJUSTMENT',
        amount: payout.amount,
        balanceBefore: wallet.currentBalance - payout.amount,
        balanceAfter: wallet.currentBalance,
        description: `Payout returned to wallet: ${reason}`,
        referenceId: payoutId,
      },
    });
    return true;
  });
}

export const payoutService = {
  /** Approve a pending payout and send the money. */
  async approve(payoutId: string) {
    const payout = await prisma.payout.findUnique({
      where: { id: payoutId },
      include: { seller: { select: { businessName: true } } },
    });
    if (!payout) throw new ApiError(404, 'Payout not found');
    if (payout.status !== 'PENDING') throw new ApiError(409, `This payout is already ${payout.status.toLowerCase()}.`);
    if (!payout.destinationNumber || !payout.destinationNetwork) {
      throw new ApiError(400, 'This payout has no mobile money number.');
    }

    const reference = `payout-${payout.id}-${randomBytes(4).toString('hex')}`.toLowerCase();

    // 1. Claim it and take the money out of the wallet, together or not at all.
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.payout.updateMany({
        where: { id: payout.id, status: 'PENDING' },
        data: { status: 'PROCESSING', transactionReference: reference, processedAt: new Date() },
      });
      if (claimed.count === 0) throw new ApiError(409, 'This payout was just handled. Refresh the page.');

      const debited = await tx.sellerWallet.updateMany({
        where: { sellerId: payout.sellerId, currentBalance: { gte: payout.amount } },
        data: { currentBalance: { decrement: payout.amount }, totalWithdrawn: { increment: payout.amount } },
      });
      if (debited.count === 0) throw new ApiError(400, "The seller's available balance is too low for this payout.");

      const wallet = await tx.sellerWallet.findUniqueOrThrow({ where: { sellerId: payout.sellerId } });
      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          type: 'PAYOUT',
          amount: -payout.amount,
          balanceBefore: wallet.currentBalance + payout.amount,
          balanceAfter: wallet.currentBalance,
          description: `Payout to ${payout.destinationNetwork} ${payout.destinationNumber}`,
          referenceId: payout.id,
        },
      });
    });

    // 2. Send it.
    let recipientCode: string;
    try {
      const recipient = await paystackService.createTransferRecipient({
        name: payout.destinationName || payout.seller.businessName,
        accountNumber: payout.destinationNumber,
        bankCode: paystackService.getMomoProviderCode(payout.destinationNetwork),
        type: 'mobile_money',
      });
      recipientCode = recipient.recipientCode;
    } catch (error) {
      // Nothing has been sent yet, so it is safe to put everything back.
      console.error('[payout] recipient refused:', error);
      await returnToWallet(payout.id, ['PROCESSING'], 'PENDING', 'Paystack did not accept the recipient');
      throw new ApiError(502, "Paystack didn't accept this mobile money account. Nothing was sent; the payout is still pending.");
    }

    try {
      await paystackService.initiateTransfer({
        amountInPesewas: payout.amount,
        recipientCode,
        reason: `${platformName()} seller payout for ${payout.seller.businessName}`,
        reference,
      });
    } catch (error) {
      console.error('[payout] transfer error:', { payoutId: payout.id, reference, error });
      if (error instanceof PaystackRejectedError) {
        await returnToWallet(payout.id, ['PROCESSING'], 'PENDING', 'Paystack refused the transfer');
        throw new ApiError(502, 'Paystack refused the transfer. Nothing was sent; the payout is still pending.');
      }
      // No clear answer (timeout, dropped connection): the money may be on its
      // way. Leave it as processing; sending again could pay twice.
      await prisma.payout.update({
        where: { id: payout.id },
        data: { notes: `No answer from Paystack. Check transfer ${reference} in the Paystack dashboard.` },
      });
      throw new ApiError(
        502,
        `Paystack didn't answer, so the money may or may not have been sent. The payout stays "processing". Check transfer ${reference} in your Paystack dashboard.`,
      );
    }

    return { payoutId: payout.id, reference, status: 'PROCESSING' as const, amount: payout.amount };
  },

  /**
   * Cancel a payout that hasn't been sent. One that is processing can't be:
   * the transfer is already with Paystack, which reports how it ends.
   */
  async cancel(payoutId: string, reason: string) {
    const { count } = await prisma.payout.updateMany({
      where: { id: payoutId, status: 'PENDING' },
      data: { status: 'CANCELLED', notes: reason },
    });
    if (count > 0) return;

    const payout = await prisma.payout.findUnique({ where: { id: payoutId }, select: { status: true } });
    if (!payout) throw new ApiError(404, 'Payout not found');
    throw new ApiError(
      409,
      payout.status === 'PROCESSING'
        ? 'This payout has already been sent to Paystack, so it can no longer be cancelled.'
        : `This payout is already ${payout.status.toLowerCase()}.`,
    );
  },

  /**
   * Record how Paystack says a transfer ended (its webhook). Safe to call
   * more than once. `references` are the transfer's reference and code; older
   * payouts were saved under the code.
   */
  async settle(references: (string | undefined)[], outcome: 'success' | 'failed' | 'reversed', reason?: string) {
    const known = references.filter((r): r is string => typeof r === 'string' && r.length > 0);
    if (known.length === 0) return;
    const payout = await prisma.payout.findFirst({ where: { transactionReference: { in: known } }, select: { id: true } });
    if (!payout) return; // e.g. a customer refund sent by transfer

    if (outcome === 'success') {
      await prisma.payout.updateMany({
        where: { id: payout.id, status: 'PROCESSING' },
        data: { status: 'PAID', processedAt: new Date(), notes: null },
      });
      return;
    }
    // "reversed" can arrive after "success": the money came back.
    await returnToWallet(
      payout.id,
      outcome === 'reversed' ? ['PROCESSING', 'PAID'] : ['PROCESSING'],
      'FAILED',
      reason || (outcome === 'reversed' ? 'Transfer reversed' : 'Transfer failed'),
    );
  },
};

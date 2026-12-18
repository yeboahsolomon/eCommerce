/**
 * Payment alerts: money problems a person has to look at, kept until someone
 * marks them as dealt with. Raised by the payment code (a payment that matches
 * no order, an order paid twice, a wrong amount, a refund that failed) and by
 * the daily check against Paystack's records.
 *
 * Raising an alert never fails the payment work that found the problem.
 */
import type { PaymentAlertKind, Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { paystackService } from './paystack.service.js';

export interface NewPaymentAlert {
  kind: PaymentAlertKind;
  /** The Paystack transaction reference the problem is about */
  reference: string;
  message: string;
  paymentId?: string | null;
  orderId?: string | null;
  orderNumber?: string | null;
  amountInPesewas?: number | null;
}

/** Problems where giving the money back is the usual fix. */
export const REFUNDABLE_ALERTS: readonly PaymentAlertKind[] = [
  'UNMATCHED_PAYMENT',
  'DOUBLE_PAYMENT',
  'AMOUNT_MISMATCH',
  'LATE_REFUND_FAILED',
];

export type PaymentAlertStatus = 'open' | 'resolved' | 'all';

/** Record a problem once per kind and reference (Paystack resends events). */
export async function raisePaymentAlert(alert: NewPaymentAlert): Promise<void> {
  console.error(`💳 Payment alert (${alert.kind}): ${alert.message}`);
  try {
    await prisma.paymentAlert.upsert({
      where: { kind_reference: { kind: alert.kind, reference: alert.reference } },
      create: {
        kind: alert.kind,
        reference: alert.reference.slice(0, 100),
        message: alert.message.slice(0, 500),
        paymentId: alert.paymentId ?? null,
        orderId: alert.orderId ?? null,
        orderNumber: alert.orderNumber ?? null,
        amountInPesewas: alert.amountInPesewas ?? null,
      },
      update: {},
    });
  } catch (error) {
    console.error('Could not record the payment alert:', error);
  }
}

export const paymentAlertsService = {
  async list({ status, page, limit }: { status: PaymentAlertStatus; page: number; limit: number }) {
    const where: Prisma.PaymentAlertWhereInput =
      status === 'open' ? { resolvedAt: null } : status === 'resolved' ? { resolvedAt: { not: null } } : {};
    const [alerts, total, open] = await Promise.all([
      prisma.paymentAlert.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.paymentAlert.count({ where }),
      prisma.paymentAlert.count({ where: { resolvedAt: null } }),
    ]);
    return {
      alerts: alerts.map((a) => ({ ...a, canRefund: a.resolvedAt === null && REFUNDABLE_ALERTS.includes(a.kind) })),
      open,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  },

  countOpen() {
    return prisma.paymentAlert.count({ where: { resolvedAt: null } });
  },

  /** Mark a problem as dealt with, saying how. */
  async resolve(id: string, adminId: string, note: string) {
    const done = await prisma.paymentAlert.updateMany({
      where: { id, resolvedAt: null },
      data: { resolvedAt: new Date(), resolvedById: adminId, resolution: note },
    });
    if (done.count === 0) await this.explainNotOpen(id);
    return prisma.paymentAlert.findUniqueOrThrow({ where: { id } });
  },

  /** Give the money back through Paystack, and close the alert. */
  async refund(id: string, adminId: string, note?: string) {
    const alert = await prisma.paymentAlert.findUnique({ where: { id } });
    if (!alert) throw new ApiError(404, 'Alert not found');
    if (!REFUNDABLE_ALERTS.includes(alert.kind)) {
      throw new ApiError(400, "This kind of alert isn't settled with a refund. Mark it as resolved instead.");
    }

    // Claim it first, so two clicks can't refund twice
    const claimed = await prisma.paymentAlert.updateMany({
      where: { id, resolvedAt: null },
      data: { resolvedAt: new Date(), resolvedById: adminId, resolution: 'Refunding through Paystack…' },
    });
    if (claimed.count === 0) await this.explainNotOpen(id);

    const refunded = await paystackService.createRefund(alert.reference).catch(() => false);
    if (!refunded) {
      await prisma.paymentAlert.update({
        where: { id },
        data: { resolvedAt: null, resolvedById: null, resolution: null },
      });
      throw new ApiError(
        502,
        "Paystack didn't accept the refund. It may already be refunded: check the payment in the Paystack dashboard.",
      );
    }

    const resolution = note?.trim() ? `Refunded through Paystack. ${note.trim()}` : 'Refunded through Paystack';
    await prisma.$transaction(async (tx) => {
      // Money taken after an order closed is this payment's own: record the refund on it
      if (alert.kind === 'LATE_REFUND_FAILED' && alert.paymentId) {
        await tx.payment.update({
          where: { id: alert.paymentId },
          data: { status: 'REFUNDED', failureReason: 'Paid after the order was closed, so it was refunded' },
        });
        await tx.refund.create({
          data: {
            paymentId: alert.paymentId,
            amountInPesewas: alert.amountInPesewas ?? 0,
            reason: 'Paid after the order was closed',
            gatewayReference: alert.reference,
            status: 'SUCCESS',
            processedAt: new Date(),
          },
        });
      }
      await tx.paymentAlert.update({ where: { id }, data: { resolution: resolution.slice(0, 500) } });
    });
    return prisma.paymentAlert.findUniqueOrThrow({ where: { id } });
  },

  async explainNotOpen(id: string): Promise<never> {
    const exists = await prisma.paymentAlert.findUnique({ where: { id }, select: { id: true } });
    throw exists ? new ApiError(409, 'This alert was already dealt with') : new ApiError(404, 'Alert not found');
  },
};

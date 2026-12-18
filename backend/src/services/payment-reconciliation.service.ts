/**
 * The daily check against Paystack's own records, so a lost webhook or a
 * mistake on either side is found within a day:
 *
 * 1. Every payment Paystack shows as successful in the period goes through the
 *    usual settlement (applyPaystackTransaction). It is idempotent: a payment
 *    already settled is left alone, a missed one is settled now, and money that
 *    matches no order, a double payment or a wrong amount raises an alert.
 * 2. Every payment we marked as paid in the period that Paystack's list doesn't
 *    have is asked about one by one; if Paystack doesn't call it successful,
 *    an alert is raised (MISSING_AT_PAYSTACK).
 *
 * Skipped without a secret key (simulated payments).
 */
import prisma from '../config/database.js';
import { paystackService } from './paystack.service.js';
import { paymentService, SETTLED_PAYMENT_STATUSES } from './payment.service.js';
import { raisePaymentAlert } from './payment-alerts.service.js';

/** Enough for 10,000 payments a day; past that, the rest wait for the next run's alerts. */
const MAX_PAGES = 100;

export interface ReconciliationReport {
  skipped?: 'no-keys';
  from: string;
  to: string;
  /** Successful payments Paystack listed */
  checked: number;
  /** Of those, payments we hadn't settled until now */
  settledNow: number;
  /** Our paid payments Paystack doesn't show as paid */
  missingAtPaystack: number;
}

/** Yesterday, midnight to midnight, in Ghana time (UTC, no daylight saving). */
export function previousDay(now = new Date()): { from: Date; to: Date } {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { from: new Date(to.getTime() - 24 * 3600_000), to };
}

export async function reconcileWithPaystack({ from, to } = previousDay()): Promise<ReconciliationReport> {
  const report: ReconciliationReport = { from: from.toISOString(), to: to.toISOString(), checked: 0, settledNow: 0, missingAtPaystack: 0 };
  if (!paystackService.isLive) return { ...report, skipped: 'no-keys' };

  // 1. Paystack's side
  const paidAtPaystack = new Set<string>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { transactions, pageCount } = await paystackService.listTransactions({ from, to, status: 'success', page });
    for (const t of transactions) {
      if (t.status !== 'success' || !t.reference) continue;
      paidAtPaystack.add(t.reference);
      report.checked++;
      const before = await prisma.payment.findFirst({
        where: { gatewayReference: t.reference },
        select: { status: true },
      });
      await paymentService.applyPaystackTransaction(t);
      const after = await prisma.payment.findFirst({ where: { gatewayReference: t.reference }, select: { status: true } });
      const wasSettled = before && (SETTLED_PAYMENT_STATUSES as readonly string[]).includes(before.status);
      if (!wasSettled && after?.status === 'SUCCESS') report.settledNow++;
    }
    if (page >= pageCount || transactions.length === 0) break;
  }

  // 2. Our side
  const ours = await prisma.payment.findMany({
    where: { gatewayProvider: 'paystack', status: 'SUCCESS', confirmedAt: { gte: from, lt: to } },
    select: { id: true, gatewayReference: true, amountInPesewas: true, orderId: true, order: { select: { orderNumber: true } } },
  });
  for (const payment of ours) {
    const reference = payment.gatewayReference;
    if (!reference || paidAtPaystack.has(reference)) continue;
    // Not in the list: perhaps paid just across midnight. Ask about this one.
    const verified = await paystackService.verifyTransaction(reference).catch(() => null);
    // Only a real answer counts: unreachable or an error is asked again next run
    const answered = verified && (verified.status === true || /not found/i.test(verified.message ?? ''));
    if (!answered) continue;
    if (verified.data?.status === 'success') continue;
    report.missingAtPaystack++;
    await raisePaymentAlert({
      kind: 'MISSING_AT_PAYSTACK',
      reference,
      paymentId: payment.id,
      orderId: payment.orderId,
      orderNumber: payment.order.orderNumber,
      amountInPesewas: payment.amountInPesewas,
      message: `Order ${payment.order.orderNumber} is marked as paid, but Paystack ${verified.status ? `shows payment ${reference} as "${verified.data?.status}"` : `has no payment ${reference}`}.`,
    });
  }

  return report;
}

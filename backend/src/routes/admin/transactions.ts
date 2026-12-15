import { Router } from 'express';
import type { PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { queryOneOf, queryText } from '../../utils/query-params.js';

const router = Router();

const MAX_ROWS = 100;

// The names the dashboard shows, and filters by.
const METHOD_LABELS: Record<PaymentMethod, string> = {
  CARD: 'Paystack',
  MOMO_MTN: 'MTN MoMo',
  MOMO_VODAFONE: 'Telecel Cash',
  MOMO_AIRTELTIGO: 'AirtelTigo',
  BANK_TRANSFER: 'Bank Transfer',
  CASH_ON_DELIVERY: 'Cash on Delivery',
};
const STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Pending',
  PROCESSING: 'Pending',
  SUCCESS: 'Success',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
  PARTIALLY_REFUNDED: 'Partly refunded',
  CANCELLED: 'Cancelled',
};

/** The database values behind a label (several statuses can share one). */
function valuesFor<T extends string>(labels: Record<T, string>, label: unknown): T[] | undefined {
  const wanted = queryOneOf(label, [...new Set(Object.values<string>(labels))]);
  return wanted ? (Object.keys(labels) as T[]).filter((key) => labels[key] === wanted) : undefined;
}

// GET /api/admin/transactions/summary
router.get('/summary', asyncHandler(async (_req, res) => {
  const groups = await prisma.payment.groupBy({
    by: ['status'],
    _count: { _all: true },
    _sum: { amountInPesewas: true },
  });
  const of = (status: PaymentStatus) => groups.find((g) => g.status === status);
  const count = (status: PaymentStatus) => of(status)?._count._all ?? 0;

  const total = groups.reduce((sum, g) => sum + g._count._all, 0);
  // A refunded payment did go through, so it still counts as a success.
  const succeeded = count('SUCCESS') + count('REFUNDED') + count('PARTIALLY_REFUNDED');

  res.json({
    success: true,
    data: {
      totalPaidOutInPesewas: of('SUCCESS')?._sum.amountInPesewas ?? 0,
      pendingSettlementsInPesewas: of('PENDING')?._sum.amountInPesewas ?? 0,
      failedTransactions: count('FAILED'),
      successRate: total > 0 ? Math.round((succeeded / total) * 1000) / 10 : 0,
    },
  });
}));

// GET /api/admin/transactions
router.get('/', asyncHandler(async (req, res) => {
  const statuses = valuesFor(STATUS_LABELS, req.query.status);
  const methods = valuesFor(METHOD_LABELS, req.query.method);
  const search = queryText(req.query.search);

  const where: Prisma.PaymentWhereInput = {
    ...(statuses && { status: { in: statuses } }),
    ...(methods && { method: { in: methods } }),
  };
  if (search) {
    const contains = { contains: search, mode: 'insensitive' as const };
    where.OR = [
      { gatewayReference: contains },
      { id: contains },
      { order: { orderNumber: contains } },
      { order: { user: { firstName: contains } } },
      { order: { user: { lastName: contains } } },
    ];
  }

  const payments = await prisma.payment.findMany({
    where,
    select: {
      id: true,
      gatewayReference: true,
      amountInPesewas: true,
      method: true,
      status: true,
      createdAt: true,
      order: { select: { customerPhone: true, user: { select: { firstName: true, lastName: true } } } },
    },
    orderBy: { createdAt: 'desc' },
    take: MAX_ROWS,
  });

  res.json({
    success: true,
    data: payments.map((p) => ({
      id: p.id,
      referenceId: p.gatewayReference || p.id.slice(-8).toUpperCase(),
      customerName: `${p.order.user.firstName} ${p.order.user.lastName}`,
      customerPhone: p.order.customerPhone || 'N/A',
      amount: p.amountInPesewas / 100,
      method: METHOD_LABELS[p.method],
      status: STATUS_LABELS[p.status],
      date: p.createdAt.toISOString(),
    })),
  });
}));

export default router;

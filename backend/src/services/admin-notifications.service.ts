import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';

// The admin bell has two lists:
//   activity – things that happened (a new order, a dispute...), read or unread
//   actions  – work waiting right now (12 products low on stock...)
// Both are read from the records themselves, so nothing has to remember to
// "send" a notification. Only what each admin has read is stored.

export const NOTIFICATION_TYPES = ['order', 'application', 'payout', 'dispute', 'report', 'payment'] as const;
export type AdminNotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface AdminNotification {
  /** "<type>:<record id>", used to mark it as read */
  key: string;
  type: AdminNotificationType;
  title: string;
  message: string;
  link: string;
  urgent: boolean;
  createdAt: Date;
  read: boolean;
}

export interface AdminAction {
  id: string;
  severity: 'critical' | 'attention';
  title: string;
  message: string;
  count: number;
  link: string;
}

const DAY = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 30;
const MAX_ITEMS = 50;
/** The row whose readAt means "everything up to here is read". */
const ALL_READ = 'all';

type Item = Omit<AdminNotification, 'key' | 'type' | 'read'> & { id: string };
interface Source {
  list(since: Date): Promise<Item[]>;
  countUnread(since: Date, readIds: string[]): Promise<number>;
}

const cedis = (pesewas: number) =>
  `₵${(pesewas / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const search = (path: string, value: string) => `${path}?search=${encodeURIComponent(value)}`;
const newest = { orderBy: { createdAt: 'desc' }, take: MAX_ITEMS } as const;
const unread = (since: Date, readIds: string[]) => ({ createdAt: { gt: since }, id: { notIn: readIds } });

const SOURCES: Record<AdminNotificationType, Source> = {
  order: {
    async list(since) {
      const rows = await prisma.order.findMany({
        where: { createdAt: { gt: since } },
        select: { id: true, orderNumber: true, totalInPesewas: true, shippingFullName: true, internalRiskFlag: true, createdAt: true },
        ...newest,
      });
      return rows.map((o) => ({
        id: o.id,
        title: o.internalRiskFlag ? 'New order flagged for review' : 'New order',
        message: `#${o.orderNumber} from ${o.shippingFullName}, ${cedis(o.totalInPesewas)}`,
        link: search('/admin/orders', o.orderNumber),
        urgent: o.internalRiskFlag,
        createdAt: o.createdAt,
      }));
    },
    countUnread: (since, readIds) => prisma.order.count({ where: unread(since, readIds) }),
  },

  application: {
    async list(since) {
      const rows = await prisma.sellerApplication.findMany({
        where: { createdAt: { gt: since } },
        select: { id: true, storeName: true, ghanaRegion: true, createdAt: true },
        ...newest,
      });
      return rows.map((a) => ({
        id: a.id,
        title: 'New seller application',
        message: `${a.storeName}, ${a.ghanaRegion}`,
        link: `/admin/applications/${a.id}`,
        urgent: false,
        createdAt: a.createdAt,
      }));
    },
    countUnread: (since, readIds) => prisma.sellerApplication.count({ where: unread(since, readIds) }),
  },

  payout: {
    async list(since) {
      const rows = await prisma.payout.findMany({
        where: { createdAt: { gt: since } },
        select: { id: true, amount: true, createdAt: true, seller: { select: { businessName: true } } },
        ...newest,
      });
      return rows.map((p) => ({
        id: p.id,
        title: 'Payout requested',
        message: `${p.seller.businessName} asked for ${cedis(p.amount)}`,
        link: '/admin/payouts',
        urgent: false,
        createdAt: p.createdAt,
      }));
    },
    countUnread: (since, readIds) => prisma.payout.count({ where: unread(since, readIds) }),
  },

  dispute: {
    async list(since) {
      const rows = await prisma.dispute.findMany({
        where: { createdAt: { gt: since } },
        select: { id: true, reason: true, createdAt: true, order: { select: { orderNumber: true } } },
        ...newest,
      });
      return rows.map((d) => ({
        id: d.id,
        title: 'New dispute',
        message: `Order #${d.order.orderNumber}: ${d.reason}`,
        link: '/admin/disputes',
        urgent: true,
        createdAt: d.createdAt,
      }));
    },
    countUnread: (since, readIds) => prisma.dispute.count({ where: unread(since, readIds) }),
  },

  report: {
    async list(since) {
      const rows = await prisma.flaggedProduct.findMany({
        where: { createdAt: { gt: since } },
        select: { id: true, reason: true, createdAt: true, product: { select: { name: true } } },
        ...newest,
      });
      return rows.map((f) => ({
        id: f.id,
        title: 'Product reported',
        message: `${f.product.name}: ${f.reason}`,
        link: '/admin/disputes?tab=flagged',
        urgent: true,
        createdAt: f.createdAt,
      }));
    },
    countUnread: (since, readIds) => prisma.flaggedProduct.count({ where: unread(since, readIds) }),
  },

  // A payment can fail long after it was started, so these go by the last change.
  payment: {
    async list(since) {
      const rows = await prisma.payment.findMany({
        where: { status: 'FAILED', updatedAt: { gt: since } },
        select: { id: true, amountInPesewas: true, updatedAt: true, order: { select: { orderNumber: true } } },
        orderBy: { updatedAt: 'desc' },
        take: MAX_ITEMS,
      });
      return rows.map((p) => ({
        id: p.id,
        title: 'Payment failed',
        message: `Order #${p.order.orderNumber}, ${cedis(p.amountInPesewas)}`,
        link: search('/admin/transactions', p.order.orderNumber),
        urgent: true,
        createdAt: p.updatedAt,
      }));
    },
    countUnread: (since, readIds) =>
      prisma.payment.count({ where: { status: 'FAILED', updatedAt: { gt: since }, id: { notIn: readIds } } }),
  },
};

const windowStart = () => new Date(Date.now() - WINDOW_DAYS * DAY);

/** What this admin has read: everything up to a moment, plus single items after it. */
async function readState(adminId: string) {
  const rows = await prisma.adminNotificationRead.findMany({ where: { adminId }, select: { key: true, readAt: true } });
  return {
    allReadAt: rows.find((r) => r.key === ALL_READ)?.readAt ?? new Date(0),
    keys: new Set(rows.map((r) => r.key)),
  };
}

async function countUnread({ allReadAt, keys }: Awaited<ReturnType<typeof readState>>) {
  const start = windowStart();
  const since = allReadAt > start ? allReadAt : start;
  const counts = await Promise.all(
    NOTIFICATION_TYPES.map((type) => {
      const prefix = `${type}:`;
      const readIds = [...keys].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
      return SOURCES[type].countUnread(since, readIds);
    }),
  );
  return counts.reduce((sum, n) => sum + n, 0);
}

/** Work waiting right now. Each link opens the list filtered to the same records. */
async function getActions(): Promise<AdminAction[]> {
  const aDayAgo = new Date(Date.now() - DAY);
  const threeDaysAgo = new Date(Date.now() - 3 * DAY);
  const toReview: Prisma.SellerApplicationWhereInput = { status: { in: ['PENDING', 'REVIEWING'] } };

  const [
    disputes, reports, riskyOrders, failedPayments, payouts, applications, oldApplications,
    stalePending, staleProcessing, reportedReviews, paymentAlerts, [stock],
  ] = await Promise.all([
    prisma.dispute.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
    prisma.flaggedProduct.count({ where: { status: 'PENDING' } }),
    prisma.order.count({ where: FLAGGED_ORDERS }),
    prisma.payment.count({ where: { status: 'FAILED', updatedAt: { gte: threeDaysAgo } } }),
    prisma.payout.count({ where: { status: 'PENDING' } }),
    prisma.sellerApplication.count({ where: toReview }),
    prisma.sellerApplication.count({ where: { ...toReview, createdAt: { lt: aDayAgo } } }),
    prisma.order.count({ where: { status: 'PENDING', createdAt: { lt: aDayAgo } } }),
    prisma.order.count({ where: { status: 'PROCESSING', updatedAt: { lt: threeDaysAgo } } }),
    prisma.review.count({ where: { reports: { some: { resolvedAt: null } } } }),
    prisma.paymentAlert.count({ where: { resolvedAt: null } }),
    prisma.$queryRaw<{ out: number; low: number }[]>`
      SELECT COUNT(*) FILTER (WHERE "stockQuantity" <= 0)::int AS "out",
             COUNT(*) FILTER (WHERE "stockQuantity" > 0)::int AS "low"
      FROM "Product"
      WHERE "trackInventory" = true AND "isActive" = true AND "stockQuantity" <= GREATEST("lowStockThreshold", 0)
    `,
  ]);

  const actions: AdminAction[] = [
    { id: 'payment-alerts', severity: 'critical', title: 'Payment alerts', count: paymentAlerts,
      message: `${plural(paymentAlerts, 'payment problem')} to deal with`, link: '/admin/payment-alerts' },
    { id: 'disputes', severity: 'critical', title: 'Open disputes', count: disputes,
      message: `${plural(disputes, 'dispute')} to settle`, link: '/admin/disputes' },
    { id: 'reports', severity: 'critical', title: 'Reported products', count: reports,
      message: `${plural(reports, 'report')} to check`, link: '/admin/disputes?tab=flagged' },
    { id: 'reported-reviews', severity: 'attention', title: 'Reported reviews', count: reportedReviews,
      message: `${plural(reportedReviews, 'review')} to check`, link: '/admin/reviews?status=reported' },
    { id: 'risky-orders', severity: 'critical', title: 'Flagged orders', count: riskyOrders,
      message: `${plural(riskyOrders, 'order')} flagged for review`, link: '/admin/orders?status=FLAGGED' },
    { id: 'failed-payments', severity: 'critical', title: 'Failed payments', count: failedPayments,
      message: `${plural(failedPayments, 'payment')} failed in the last 3 days`, link: '/admin/transactions?status=Failed' },
    { id: 'payouts', severity: 'attention', title: 'Payout requests', count: payouts,
      message: `${plural(payouts, 'payout')} waiting for approval`, link: '/admin/payouts?status=PENDING' },
    { id: 'applications', severity: 'attention', title: 'Seller applications', count: applications,
      message: `${plural(applications, 'application')} to review${oldApplications > 0 ? ` (${oldApplications} waiting over a day)` : ''}`,
      link: '/admin/applications' },
    { id: 'stale-pending', severity: 'attention', title: 'Orders still pending', count: stalePending,
      message: `${plural(stalePending, 'order')} pending for over a day`, link: '/admin/orders?status=PENDING' },
    { id: 'stale-processing', severity: 'attention', title: 'Orders stuck in processing', count: staleProcessing,
      message: `${plural(staleProcessing, 'order')} not updated for over 3 days`, link: '/admin/orders?status=PROCESSING' },
    { id: 'out-of-stock', severity: 'attention', title: 'Out of stock', count: stock?.out ?? 0,
      message: `${plural(stock?.out ?? 0, 'product')} in the store with no stock left`, link: '/admin/products?status=out-of-stock' },
    { id: 'low-stock', severity: 'attention', title: 'Low stock', count: stock?.low ?? 0,
      message: `${plural(stock?.low ?? 0, 'product')} running low`, link: '/admin/products?status=low-stock' },
  ];
  return actions.filter((a) => a.count > 0);
}

/** Orders the risk check flagged that can still be acted on. */
export const FLAGGED_ORDERS: Prisma.OrderWhereInput = {
  internalRiskFlag: true,
  status: { notIn: ['DELIVERED', 'CANCELLED', 'REFUNDED', 'FAILED'] },
};

export const adminNotificationsService = {
  async getAll(adminId: string) {
    // Taken before reading, so "mark all as read" can't cover an event that isn't in this list.
    const asOf = new Date();
    const state = await readState(adminId);
    const [actions, unreadCount, ...lists] = await Promise.all([
      getActions(),
      countUnread(state),
      ...NOTIFICATION_TYPES.map(async (type) =>
        (await SOURCES[type].list(windowStart())).map(({ id, ...item }): AdminNotification => {
          const key = `${type}:${id}`;
          return { ...item, key, type, read: item.createdAt <= state.allReadAt || state.keys.has(key) };
        })),
    ]);
    const activity = lists
      .flat()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, MAX_ITEMS);
    return { asOf, unreadCount, activity, actions };
  },

  async getUnreadCount(adminId: string) {
    return countUnread(await readState(adminId));
  },

  async markRead(adminId: string, key: string) {
    const readAt = new Date();
    await prisma.adminNotificationRead.upsert({
      where: { adminId_key: { adminId, key } },
      create: { adminId, key, readAt },
      update: {},
    });
    // Marks for events that have left the list are no longer needed.
    await prisma.adminNotificationRead.deleteMany({
      where: { adminId, key: { not: ALL_READ }, readAt: { lt: windowStart() } },
    });
  },

  /** Everything up to `upTo` is read; anything newer stays unread. */
  async markAllRead(adminId: string, upTo: Date) {
    const readAt = new Date(Math.min(upTo.getTime(), Date.now()));
    await prisma.$transaction([
      prisma.adminNotificationRead.upsert({
        where: { adminId_key: { adminId, key: ALL_READ } },
        create: { adminId, key: ALL_READ, readAt },
        update: { readAt },
      }),
      prisma.adminNotificationRead.deleteMany({
        where: { adminId, key: { not: ALL_READ }, readAt: { lte: readAt } },
      }),
    ]);
  },
};

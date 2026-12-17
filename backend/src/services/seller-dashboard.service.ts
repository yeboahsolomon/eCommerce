import { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { lowStock, OUT_OF_STOCK, SOLD_SELLER_ORDER, UNPAID_ORDER_STATUSES } from '../utils/seller-sales.js';
import { reviewService } from './review.service.js';
import { SellerAnalyticsService } from './seller-analytics.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const BEST_SELLERS = 5;

/** The periods a seller can choose on the overview page. */
export const OVERVIEW_DAYS = ['7', '30', '90'] as const;

const analytics = new SellerAnalyticsService();

// Ghana is on UTC all year, so a UTC day is the seller's day.
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

interface Totals {
  salesInPesewas: number;
  orders: number;
}

function sum(days: Totals[]): Totals {
  return days.reduce(
    (total, day) => ({
      salesInPesewas: total.salesInPesewas + day.salesInPesewas,
      orders: total.orders + day.orders,
    }),
    { salesInPesewas: 0, orders: 0 },
  );
}

/** Change against the period before, in whole percent; null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}

/** Sales per day from `since` (a UTC midnight), one entry for each of `days` days. */
async function dailySales(sellerId: string, since: Date, days: number) {
  const rows = await prisma.$queryRaw<{ day: string; sales: number; orders: number }[]>`
    SELECT to_char(so."createdAt", 'YYYY-MM-DD') AS day,
           SUM(so."totalInPesewas")::float8 AS sales,
           COUNT(*)::int AS orders
    FROM "SellerOrder" so
    JOIN "Order" o ON o.id = so."orderId"
    WHERE so."sellerId" = ${sellerId}
      AND so."createdAt" >= ${since}
      AND so.status::text NOT IN (${Prisma.join(SOLD_SELLER_ORDER.status.notIn)})
      AND o.status::text NOT IN (${Prisma.join(UNPAID_ORDER_STATUSES)})
    GROUP BY 1`;
  const byDay = new Map(rows.map((row) => [row.day, row]));

  return Array.from({ length: days }, (_, i) => {
    const date = isoDay(new Date(since.getTime() + i * DAY_MS));
    const row = byDay.get(date);
    return { date, salesInPesewas: row?.sales ?? 0, orders: row?.orders ?? 0 };
  });
}

export const sellerDashboardService = {
  /** Sales figures for the last `days` days (today included), next to the same number of days before. */
  async overview(sellerId: string, days: number, now = new Date()) {
    const today = new Date(`${isoDay(now)}T00:00:00.000Z`);
    const startDate = new Date(today.getTime() - (days - 1) * DAY_MS);
    const compareFrom = new Date(startDate.getTime() - days * DAY_MS);

    const [daily, best, rating, wallet, activeProducts] = await Promise.all([
      dailySales(sellerId, compareFrom, days * 2),
      analytics.bestSellersOf(sellerId, { startDate, endDate: now }, BEST_SELLERS),
      reviewService.storeRating(sellerId),
      prisma.sellerWallet.findUnique({ where: { sellerId }, select: { currentBalance: true, pendingBalance: true } }),
      prisma.product.count({ where: { sellerId, isActive: true } }),
    ]);

    const series = daily.slice(days);
    const current = sum(series);
    const previous = sum(daily.slice(0, days));

    return {
      days,
      sales: {
        totalInPesewas: current.salesInPesewas,
        change: percentChange(current.salesInPesewas, previous.salesInPesewas),
      },
      orders: { total: current.orders, change: percentChange(current.orders, previous.orders) },
      averageOrderInPesewas: current.orders ? Math.round(current.salesInPesewas / current.orders) : 0,
      rating: { average: rating.averageRating, count: rating.totalReviews },
      wallet: { availableInPesewas: wallet?.currentBalance ?? 0, pendingInPesewas: wallet?.pendingBalance ?? 0 },
      activeProducts,
      series,
      bestSellers: best,
    };
  },

  /** What is waiting for the seller: the numbers in the menu and at the top of the overview. */
  async tasks(sellerId: string) {
    const paid = { status: { notIn: UNPAID_ORDER_STATUSES } };
    const [newOrders, toShip, returnRequests, questions, outOfStock, low] = await Promise.all([
      prisma.sellerOrder.count({ where: { sellerId, status: 'PENDING', order: paid } }),
      prisma.sellerOrder.count({ where: { sellerId, status: 'PROCESSING', order: paid } }),
      prisma.returnRequest.count({ where: { sellerOrder: { sellerId }, status: 'REQUESTED' } }),
      prisma.productQuestion.count({ where: { product: { sellerId }, answeredAt: null } }),
      prisma.product.count({ where: { sellerId, isActive: true, ...OUT_OF_STOCK } }),
      prisma.product.count({ where: { sellerId, isActive: true, ...lowStock() } }),
    ]);
    return { newOrders, toShip, returnRequests, questions, outOfStock, lowStock: low - outOfStock };
  },
};

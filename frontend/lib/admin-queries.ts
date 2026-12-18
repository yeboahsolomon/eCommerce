import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { adminAuthApi } from '@/lib/api/adminAuth';
import type { ApiResponse } from '@/lib/api/client';
import type { AdminReviewKind, PaymentAlertStatus } from '@/types/admin';

// ─────────────────────────────────────────────────────────────
// Admin data fetching, in one place.
//
// Every admin page reads through TanStack Query with these definitions,
// so data is cached between pages (going back to a page shows it at
// once and refreshes in the background), identical requests made at the
// same time are merged, and the sidebar can prefetch a page's data when
// the pointer rests on its link.
// ─────────────────────────────────────────────────────────────

/** Turn the API's `{ success, data, message }` into data, or throw so the query shows an error. */
export async function unwrap<T>(promise: Promise<ApiResponse<T>>): Promise<T> {
  const res = await promise;
  if (!res.success) throw new Error(res.message || 'Request failed');
  return res.data as T;
}

type ListParams = { page?: number; limit?: number; status?: string; search?: string };

const list = { placeholderData: keepPreviousData } as const;

export const adminQueries = {
  badges: () =>
    queryOptions({
      queryKey: ['admin', 'badges'],
      queryFn: () => unwrap(api.getAdminBadges()),
      staleTime: 30_000,
      refetchInterval: 60_000,
    }),

  // Under "badges", so a page that refreshes the badges (after approving a
  // payout, closing a dispute...) refreshes the bell too.
  notifications: () =>
    queryOptions({ queryKey: ['admin', 'badges', 'notifications'], queryFn: () => unwrap(api.getAdminNotifications()) }),
  unreadCount: () =>
    queryOptions({
      queryKey: ['admin', 'badges', 'unread-count'],
      queryFn: () => unwrap(api.getAdminUnreadCount()),
      staleTime: 30_000,
      refetchInterval: 60_000,
      refetchOnWindowFocus: true,
    }),

  search: (query: string) =>
    queryOptions({ queryKey: ['admin', 'search', query], queryFn: () => unwrap(api.adminSearch(query)), staleTime: 30_000 }),

  dashboardStats: () =>
    queryOptions({ queryKey: ['admin', 'dashboard', 'stats'], queryFn: () => unwrap(api.getAdminDashboardStats()) }),
  recentOrders: () =>
    queryOptions({ queryKey: ['admin', 'dashboard', 'recent-orders'], queryFn: () => unwrap(api.getAdminDashboardRecentOrders()) }),

  salesChart: (period: string) =>
    queryOptions({
      queryKey: ['admin', 'analytics', 'sales-chart', period],
      queryFn: () => unwrap(api.getAdminSalesChart(period)),
      ...list,
    }),
  ordersByStatus: () =>
    queryOptions({ queryKey: ['admin', 'analytics', 'orders-by-status'], queryFn: () => unwrap(api.getAdminOrdersByStatus()) }),
  topCategories: (limit: number) =>
    queryOptions({ queryKey: ['admin', 'analytics', 'top-categories', limit], queryFn: () => unwrap(api.getAdminTopCategories(limit)) }),
  salesByRegion: () =>
    queryOptions({ queryKey: ['admin', 'analytics', 'by-region'], queryFn: () => unwrap(api.getAdminSalesByRegion()) }),

  orders: (params: ListParams) =>
    queryOptions({ queryKey: ['admin', 'orders', params], queryFn: () => unwrap(api.getAdminOrders(params)), ...list }),
  order: (id: string) =>
    queryOptions({ queryKey: ['admin', 'orders', 'detail', id], queryFn: () => unwrap(api.getAdminOrder(id)) }),
  applications: (params: ListParams) =>
    queryOptions({
      queryKey: ['admin', 'applications', params],
      queryFn: () => unwrap(api.getAdminSellerApplications(params)),
      ...list,
    }),
  sellers: (params: ListParams) =>
    queryOptions({ queryKey: ['admin', 'sellers', params], queryFn: () => unwrap(api.getAdminSellers(params)), ...list }),
  users: (params: ListParams & { role?: string }) =>
    queryOptions({ queryKey: ['admin', 'users', params], queryFn: () => unwrap(api.getAdminUsers(params)), ...list }),
  user: (id: string) =>
    queryOptions({ queryKey: ['admin', 'users', 'detail', id], queryFn: () => unwrap(api.getAdminUser(id)) }),
  categories: () =>
    queryOptions({ queryKey: ['admin', 'categories'], queryFn: () => unwrap(api.getAdminCategories()) }),
  reviews: (kind: AdminReviewKind, params: ListParams & { rating?: string }) =>
    queryOptions({ queryKey: ['admin', 'reviews', kind, params], queryFn: () => unwrap(api.getAdminReviews(kind, params)), ...list }),
  products: (params: ListParams) =>
    queryOptions({ queryKey: ['admin', 'products', params], queryFn: () => unwrap(api.getAdminProducts(params)), ...list }),
  payouts: (params: ListParams) =>
    queryOptions({ queryKey: ['admin', 'payouts', params], queryFn: () => unwrap(api.getAdminPayouts(params)), ...list }),
  transactions: (params: ListParams & { method?: string }) =>
    queryOptions({
      queryKey: ['admin', 'transactions', params],
      queryFn: () => unwrap(api.getAdminTransactions(params)),
      ...list,
    }),
  transaction: (id: string) =>
    queryOptions({ queryKey: ['admin', 'transactions', 'detail', id], queryFn: () => unwrap(api.getAdminTransaction(id)) }),
  paymentAlerts: (params: { status: PaymentAlertStatus; page: number; limit: number }) =>
    queryOptions({ queryKey: ['admin', 'payment-alerts', params], queryFn: () => unwrap(api.getPaymentAlerts(params)), ...list }),
  transactionsSummary: () =>
    queryOptions({ queryKey: ['admin', 'transactions', 'summary'], queryFn: () => unwrap(api.getAdminTransactionsSummary()) }),
  disputes: () => queryOptions({ queryKey: ['admin', 'disputes'], queryFn: () => unwrap(api.getAdminDisputes()) }),
  flaggedProducts: () =>
    queryOptions({ queryKey: ['admin', 'disputes', 'flagged-products'], queryFn: () => unwrap(api.getAdminFlaggedProducts()) }),
  announcements: () =>
    queryOptions({ queryKey: ['admin', 'announcements'], queryFn: () => unwrap(api.getAdminAnnouncements()) }),

  profile: () => queryOptions({ queryKey: ['admin', 'settings', 'profile'], queryFn: () => unwrap(api.getAdminProfile()) }),
  config: () => queryOptions({ queryKey: ['admin', 'settings', 'config'], queryFn: () => unwrap(api.getAdminConfig()) }),
  sampleData: () => queryOptions({ queryKey: ['admin', 'settings', 'sample-data'], queryFn: () => unwrap(api.getSampleData()) }),
  sessions: () => queryOptions({ queryKey: ['admin', 'settings', 'sessions'], queryFn: () => unwrap(adminAuthApi.getSessions()) }),
  twoFactor: () =>
    queryOptions({ queryKey: ['admin', 'settings', 'two-factor'], queryFn: () => unwrap(adminAuthApi.getTwoFactorStatus()) }),
};

/**
 * What each sidebar page shows first, so its data can be fetched while
 * the pointer is still on the link. Keep in step with each page's
 * default filters, or the prefetch is wasted.
 */
export const adminPagePrefetch: Record<string, () => { queryKey: readonly unknown[] }[]> = {
  '/admin': () => [
    adminQueries.dashboardStats(),
    adminQueries.recentOrders(),
    adminQueries.topCategories(6),
    adminQueries.salesChart('90d'),
    adminQueries.ordersByStatus(),
  ],
  '/admin/analytics': () => [
    adminQueries.salesChart('30d'),
    adminQueries.ordersByStatus(),
    adminQueries.topCategories(8),
    adminQueries.salesByRegion(),
  ],
  '/admin/categories': () => [adminQueries.categories()],
  '/admin/applications': () => [adminQueries.applications({ page: 1, limit: 15 })],
  '/admin/sellers': () => [adminQueries.sellers({ page: 1, limit: 15 })],
  '/admin/orders': () => [adminQueries.orders({ page: 1, limit: 20 })],
  '/admin/products': () => [adminQueries.products({ page: 1, limit: 20, status: 'all' })],
  '/admin/users': () => [adminQueries.users({ page: 1, limit: 20 })],
  '/admin/payouts': () => [adminQueries.payouts({ page: 1, limit: 20 })],
  '/admin/payment-alerts': () => [adminQueries.paymentAlerts({ status: 'open', page: 1, limit: 20 })],
  '/admin/transactions': () => [
    adminQueries.transactions({ page: 1, limit: 20, status: 'All', method: 'All', search: '' }),
    adminQueries.transactionsSummary(),
  ],
  '/admin/disputes': () => [adminQueries.disputes(), adminQueries.flaggedProducts()],
  '/admin/reviews': () => [
    adminQueries.reviews('products', { page: 1, limit: 20, status: undefined, rating: undefined, search: undefined }),
  ],
  '/admin/announcements': () => [adminQueries.announcements()],
  '/admin/settings': () => [adminQueries.profile(), adminQueries.config(), adminQueries.sessions(), adminQueries.twoFactor()],
};

/** `value`, but only after it has stopped changing for `delayMs` (for search boxes). */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Go back to page 1 when the filters change, in the same render, so the
 * list makes one request for the new filters instead of two.
 */
export function useResetPageOn(filterKey: string, setPage: (page: number) => void) {
  const [prevKey, setPrevKey] = useState(filterKey);
  if (prevKey !== filterKey) {
    setPrevKey(filterKey);
    setPage(1);
  }
}

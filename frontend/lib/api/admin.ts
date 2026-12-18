import { request } from './client';
import type { Coupon, Pagination } from '../../types';
import type {
  AdminAccount,
  AdminBadges,
  AdminApplicationDetail,
  AdminCategory,
  AdminCategoryInput,
  AdminDashboardStats,
  AdminNotifications,
  AdminOrderDetail,
  AdminOrderSummary,
  AdminPayout,
  PaymentAlert,
  PaymentAlertStatus,
  AdminProduct,
  AdminRecentOrder,
  AdminReview,
  AdminReviewKind,
  AdminSearchResults,
  AdminSellerApplication,
  AdminSellerDetail,
  AdminSellerSummary,
  AdminUserDetail,
  AdminUserSummary,
  Announcement,
  AnnouncementInput,
  AuditLog,
  AuditLogPage,
  Dispute,
  DisputeStatus,
  FlaggedProduct,
  FlagStatus,
  OrdersByStatus,
  PlatformSettings,
  SampleDataStatus,
  RemovedSampleData,
  SalesByRegion,
  SalesChartData,
  TopCategory,
  Transaction,
  TransactionDetail,
  TransactionsSummary,
} from '../../types/admin';

// Mutations whose response body the UI never reads are typed `unknown`.
type JsonBody = Record<string, unknown>;

export const adminApi = {
  // The top bar's search box
  async adminSearch(q: string) {
    return request<AdminSearchResults>('GET', '/admin/search', undefined, { params: { q } });
  },

  // Dashboard
  async getAdminDashboardStats() {
    return request<AdminDashboardStats>('GET', '/admin/dashboard/stats');
  },
  async getAdminDashboardRecentOrders() {
    return request<AdminRecentOrder[]>('GET', '/admin/dashboard/recent-orders');
  },

  async getAdminBadges() {
    return request<AdminBadges>('GET', '/admin/badges');
  },

  // Products (moderation: every product, hidden ones included)
  async getAdminProducts(params?: { page?: number; limit?: number; status?: string; search?: string }) {
    return request<{ products: AdminProduct[]; pagination: Pagination }>('GET', '/admin/products', undefined, { params });
  },

  async setAdminProductActive(id: string, isActive: boolean) {
    return request<{ id: string; name: string; isActive: boolean }>('PUT', `/admin/products/${id}/status`, { isActive });
  },

  async setAdminProductStock(id: string, stockQuantity: number, notes?: string) {
    return request<unknown>('PUT', `/admin/inventory/${id}`, { stockQuantity, notes });
  },

  // Categories
  async getAdminCategories() {
    return request<AdminCategory[]>('GET', '/admin/categories');
  },

  async createAdminCategory(input: AdminCategoryInput) {
    return request<unknown>('POST', '/admin/categories', input);
  },

  async updateAdminCategory(id: string, input: Partial<AdminCategoryInput>) {
    return request<unknown>('PUT', `/admin/categories/${id}`, input);
  },

  /** Save the order of one group: the main categories, or the subcategories of one. */
  async orderAdminCategories(ids: string[]) {
    return request<unknown>('PUT', '/admin/categories/order', { ids });
  },

  /** A category with products needs another one to move them to. */
  async deleteAdminCategory(id: string, moveProductsTo?: string) {
    return request<unknown>('DELETE', `/admin/categories/${id}`, { moveProductsTo });
  },

  // Reviews
  async getAdminReviews(
    kind: AdminReviewKind,
    params?: { page?: number; limit?: number; status?: string; rating?: string; search?: string },
  ) {
    return request<{ reviews: AdminReview[]; pagination: Pagination }>(
      'GET', kind === 'stores' ? '/admin/reviews/stores' : '/admin/reviews', undefined, { params });
  },

  async setAdminReviewVisible(kind: AdminReviewKind, id: string, visible: boolean) {
    return request<unknown>('PUT', `/admin/reviews/${kind === 'stores' ? 'stores/' : ''}${id}/visibility`, { visible });
  },

  async dismissAdminReviewReports(id: string) {
    return request<unknown>('POST', `/admin/reviews/${id}/dismiss-reports`);
  },

  // Notifications (the bell)
  async getAdminNotifications() {
    return request<AdminNotifications>('GET', '/admin/notifications');
  },

  async getAdminUnreadCount() {
    return request<{ count: number }>('GET', '/admin/notifications/unread-count');
  },

  async markAdminNotificationRead(key: string) {
    return request<unknown>('PUT', '/admin/notifications/read', { key });
  },

  async markAllAdminNotificationsRead(upTo: string) {
    return request<unknown>('PUT', '/admin/notifications/read-all', { upTo });
  },

  // Analytics
  async getAdminSalesChart(period = '30d') {
    return request<SalesChartData>('GET', '/admin/analytics/sales-chart', undefined, { params: { period } });
  },

  async getAdminOrdersByStatus() {
    return request<OrdersByStatus[]>('GET', '/admin/analytics/orders-by-status');
  },

  async getAdminTopCategories(limit = 10) {
    return request<TopCategory[]>('GET', '/admin/analytics/top-categories', undefined, { params: { limit } });
  },

  async getAdminSalesByRegion() {
    return request<SalesByRegion[]>('GET', '/admin/analytics/by-region');
  },

  // Orders
  async getAdminOrders(params?: { page?: number; limit?: number; status?: string; search?: string }) {
    return request<{ orders: AdminOrderSummary[]; pagination: Pagination }>('GET', '/admin/orders', undefined, { params });
  },

  async getAdminOrder(id: string) {
    return request<{ order: AdminOrderDetail }>('GET', `/admin/orders/${id}`);
  },

  async updateAdminOrderStatus(orderId: string, status: string, notes?: string) {
    return request<{ id: string; orderNumber: string; status: string }>('PUT', `/admin/orders/${orderId}/status`, { status, notes });
  },

  // Seller Applications
  async getAdminSellerApplications(params?: { page?: number; limit?: number; status?: string; search?: string }) {
    return request<{ applications: AdminSellerApplication[]; pagination: Pagination }>('GET', '/admin/seller-applications', undefined, { params });
  },

  async getAdminSellerApplication(id: string) {
    return request<AdminApplicationDetail>('GET', `/admin/seller-applications/${id}`);
  },

  async approveSellerApplication(id: string) {
    return request<unknown>('POST', `/admin/seller-applications/${id}/approve`);
  },

  async rejectSellerApplication(id: string, reason: string) {
    return request<unknown>('POST', `/admin/seller-applications/${id}/reject`, { reason });
  },

  async requestApplicationInfo(id: string, notes: string) {
    return request<unknown>('POST', `/admin/seller-applications/${id}/request-info`, { notes });
  },

  async updateApplicationNotes(id: string, notes: string) {
    return request<unknown>('PUT', `/admin/seller-applications/${id}/notes`, { notes });
  },

  // Sellers Management
  async getAdminSellers(params?: { page?: number; limit?: number; status?: string; search?: string }) {
    return request<{ sellers: AdminSellerSummary[]; pagination: Pagination }>('GET', '/admin/sellers', undefined, { params });
  },

  async getAdminSeller(id: string) {
    return request<{ seller: AdminSellerDetail }>('GET', `/admin/sellers/${id}`);
  },

  async suspendSeller(id: string, reason?: string) {
    return request<unknown>('PUT', `/admin/sellers/${id}/suspend`, { reason });
  },

  async activateSeller(id: string) {
    return request<unknown>('PUT', `/admin/sellers/${id}/activate`);
  },

  async updateSellerCommission(id: string, commissionRate: number) {
    return request<unknown>('PUT', `/admin/sellers/${id}/commission-rate`, { commissionRate });
  },

  // Users Management
  async getAdminUsers(params?: { page?: number; limit?: number; role?: string; status?: string; search?: string }) {
    return request<{ users: AdminUserSummary[]; pagination: Pagination }>('GET', '/admin/users', undefined, { params });
  },

  async getAdminUser(id: string) {
    return request<{ user: AdminUserDetail }>('GET', `/admin/users/${id}`);
  },

  async updateAdminUserStatus(id: string, status: string) {
    return request<unknown>('PUT', `/admin/users/${id}/status`, { status });
  },

  async deleteAdminUser(id: string) {
    return request<unknown>('DELETE', `/admin/users/${id}`);
  },

  // Activity Logs
  async getAdminActivityLogs(params?: { entity?: string; entityId?: string; page?: number; limit?: number }) {
    return request<AuditLogPage<AuditLog>>('GET', '/admin/activity-logs', undefined, { params });
  },

  // Payouts
  async getAdminPayouts(params?: { page?: number; limit?: number; status?: string }) {
    return request<{ payouts: AdminPayout[]; pagination: Pagination }>('GET', '/payouts/admin/all', undefined, { params });
  },

  async approvePayout(id: string) {
    return request<unknown>('POST', `/payouts/${id}/approve`);
  },

  async cancelPayout(id: string, reason?: string) {
    return request<unknown>('POST', `/payouts/${id}/cancel`, { reason });
  },

  // Coupons
  async getAdminCoupons(params?: { page?: number; limit?: number; search?: string; status?: string }) {
    return request<{ coupons: Coupon[]; pagination: Pagination }>('GET', '/admin/coupons', undefined, { params });
  },

  async createCoupon(data: JsonBody) {
    return request<{ coupon: Coupon }>('POST', '/admin/coupons', data);
  },

  async updateCoupon(id: string, data: JsonBody) {
    return request<{ coupon: Coupon }>('PUT', `/admin/coupons/${id}`, data);
  },

  async deleteCoupon(id: string) {
    return request<unknown>('DELETE', `/admin/coupons/${id}`);
  },

  async getAdminTransactions(params?: { page?: number; limit?: number; status?: string; method?: string; search?: string }) {
    return request<{ transactions: Transaction[]; pagination: Pagination }>('GET', '/admin/transactions', undefined, { params });
  },

  async getAdminTransaction(id: string) {
    return request<TransactionDetail>('GET', `/admin/transactions/${id}`);
  },

  async getPaymentAlerts(params: { status: PaymentAlertStatus; page?: number; limit?: number }) {
    return request<{ alerts: PaymentAlert[]; open: number; pagination: Pagination }>('GET', '/admin/payment-alerts', undefined, { params });
  },

  async resolvePaymentAlert(id: string, note: string) {
    return request<PaymentAlert>('POST', `/admin/payment-alerts/${id}/resolve`, { note });
  },

  async refundPaymentAlert(id: string, note?: string) {
    return request<PaymentAlert>('POST', `/admin/payment-alerts/${id}/refund`, note ? { note } : {});
  },

  async getAdminTransactionsSummary() {
    return request<TransactionsSummary>('GET', '/admin/transactions/summary');
  },

  // Settings
  async getAdminProfile() {
    return request<AdminAccount>('GET', '/admin/settings/profile');
  },

  async updateAdminProfile(data: { name: string; email: string; phone: string; currentPassword?: string }) {
    return request<AdminAccount>('PUT', '/admin/settings/profile', data);
  },

  async getAdminConfig() {
    return request<PlatformSettings>('GET', '/admin/settings/config');
  },

  async updateAdminConfig(data: Partial<Pick<PlatformSettings, 'commissionRate' | 'platformName' | 'platformTagline' | 'payOnDeliveryEnabled' | 'payOnDeliveryMaxInPesewas'>>) {
    return request<PlatformSettings>('PUT', '/admin/settings/config', data);
  },

  async getSampleData() {
    return request<SampleDataStatus>('GET', '/admin/settings/sample-data');
  },

  async removeSampleData(data: { password: string; categories: boolean }) {
    return request<RemovedSampleData>('POST', '/admin/settings/sample-data/remove', data);
  },

  // Disputes & Flags
  async getAdminDisputes() {
    return request<Dispute[]>('GET', '/admin/disputes');
  },

  async updateAdminDisputeStatus(id: string, status: DisputeStatus) {
    return request<unknown>('PUT', `/admin/disputes/${id}/status`, { status });
  },

  async getAdminFlaggedProducts() {
    return request<FlaggedProduct[]>('GET', '/admin/disputes/flagged-products');
  },

  async updateAdminFlaggedProductStatus(id: string, status: FlagStatus) {
    return request<unknown>('PUT', `/admin/disputes/flagged-products/${id}/status`, { status });
  },

  // Announcements
  async getAdminAnnouncements() {
    return request<Announcement[]>('GET', '/admin/announcements');
  },

  async createAdminAnnouncement(data: AnnouncementInput) {
    return request<Announcement>('POST', '/admin/announcements', data);
  },

  async updateAdminAnnouncement(id: string, data: Partial<AnnouncementInput>) {
    return request<Announcement>('PUT', `/admin/announcements/${id}`, data);
  },

  async deleteAdminAnnouncement(id: string) {
    return request<unknown>('DELETE', `/admin/announcements/${id}`);
  },
};

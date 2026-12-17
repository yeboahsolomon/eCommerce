import { request } from './client';
import type { Product, Pagination, ProductQueryParams } from '../../types';
import type {
  MySellerApplication,
  PayoutAccount,
  PayoutRequestResult,
  PublicSellerProfile,
  SellerDashboardStats,
  SellerOrderCloseResult,
  SellerOrderSummary,
  SellerProfile,
  SellerProfileBase,
  SellerProfileUpdate,
  SellerWallet,
  WalletHistoryItem,
} from '../../types/seller';

export const sellerApi = {
  // Application
  /** Multipart: text fields plus ghanaCardImage, ghanaCardBackImage and optional businessRegImage files. */
  async createSellerApplication(data: FormData) {
    return request<{ application: { id: string; status: string } }>('POST', '/seller/apply', data, {
      headers: { 'Content-Type': undefined },
    });
  },

  async getMySellerApplication() {
    return request<{ application: MySellerApplication | null; applications: MySellerApplication[] }>('GET', '/seller/application-status');
  },

  // Dashboard
  async getSellerProfile() {
    return request<{ profile: SellerProfile; hasPassword: boolean }>('GET', '/seller/me');
  },

  /** PUT /seller/me: only the fields given are changed. */
  async updateSellerProfile(data: SellerProfileUpdate) {
    return request<{ profile: SellerProfileBase }>('PUT', '/seller/me', data);
  },

  /** Where payouts go. Needs the owner's password, or a fresh Google sign-in when they have none. */
  async updatePayoutAccount(data: PayoutAccount & ({ password: string } | { googleCredential: string })) {
    return request<{ profile: SellerProfileBase }>('PUT', '/seller/payout-account', data);
  },

  async getSellerStats() {
    return request<SellerDashboardStats>('GET', '/seller/stats');
  },

  async getSellerProducts(params?: ProductQueryParams) {
    return request<{ products: Product[]; pagination: Pagination }>('GET', '/seller/products', undefined, { params });
  },

  async getSellerOrders(params?: { page?: number; limit?: number; status?: string }) {
    return request<{ orders: SellerOrderSummary[]; pagination: Pagination }>('GET', '/seller/orders', undefined, { params });
  },

  async updateSellerOrderStatus(
    orderId: string,
    status: string,
    shipping?: { shippingMethod?: string; trackingNumber?: string; trackingUrl?: string },
  ) {
    return request<{ order: { id: string; status: string } }>('PATCH', `/seller/orders/${orderId}/status`, { status, ...shipping });
  },

  /** Cancel an order that hasn't shipped: refunds the customer and restores stock. */
  async cancelSellerOrder(orderId: string, reason: string) {
    return request<SellerOrderCloseResult>('POST', `/seller/orders/${orderId}/cancel`, { reason });
  },

  /** Refund a shipped or delivered order; restock if the items came back. */
  async refundSellerOrder(orderId: string, reason: string, restock: boolean) {
    return request<SellerOrderCloseResult>('POST', `/seller/orders/${orderId}/refund`, { reason, restock });
  },

  // Wallet & Payouts
  async getSellerWallet() {
    return request<{ wallet: SellerWallet; history: WalletHistoryItem[] }>('GET', '/seller/wallet');
  },

  /** Pays out to the mobile money account saved in Settings. */
  async requestPayout(amountInCedis: number) {
    return request<PayoutRequestResult>('POST', '/payouts/request', { amount: Math.round(amountInCedis * 100) });
  },

  // Public Shop
  async getSellerBySlug(slug: string) {
    return request<{ profile: PublicSellerProfile }>('GET', `/seller/${slug}`);
  },

  async getSellerShopProducts(slug: string, params?: { page?: number; limit?: number; sort?: string; search?: string; category?: string }) {
    return request<{ products: Product[]; pagination: Pagination }>('GET', `/seller/${slug}/products`, undefined, { params });
  },
};

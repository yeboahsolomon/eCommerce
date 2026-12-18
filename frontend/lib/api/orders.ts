import { request } from './client';
import type { Order, Address, Pagination, CreateOrderInput, CreateAddressInput, TrackingOrder, CheckoutQuote } from '../../types';

/** How a Paystack payment went, for the page the customer comes back to. */
export interface PaystackVerification {
  /** PENDING: e.g. a mobile money prompt not approved yet. ABANDONED: Paystack's page was closed. */
  status: 'SUCCESS' | 'PENDING' | 'FAILED' | 'ABANDONED';
  orderId: string;
  orderNumber: string;
  method: string;
  cardLast4: string | null;
  cardBrand: string | null;
  momoNetwork: string | null;
  amount: number;
  /** Why it failed, when it did */
  message: string | null;
  /** Whether the order can still be paid */
  canRetry: boolean;
}

export type PaymentChannel = 'card' | 'mobile_money';

export interface PaystackStart {
  orderId: string;
  orderNumber: string;
  reference: string;
  authorizationUrl: string;
  /** For Paystack's checkout on our page */
  accessCode: string;
  /** popup: open it on our page; redirect: go to authorizationUrl (simulated payments) */
  checkout: 'popup' | 'redirect';
  amount: number;
  channel: PaymentChannel;
}

export const ordersApi = {
  /** Prices the signed-in buyer's server cart for delivery to the given address. */
  async calculateCheckout(data: { shippingRegion?: string; shippingCity?: string; couponCode?: string }) {
    return request<CheckoutQuote>('POST', '/checkout/calculate', data);
  },

  async createOrder(data: CreateOrderInput) {
    return request<{
      order: Order;
      paymentUrl?: string | null;
      reference?: string | null;
      accessCode?: string | null;
      checkout?: 'popup' | 'redirect' | null;
    }>('POST', '/orders', data);
  },

  async getOrders(params?: { page?: number; limit?: number; status?: string }) {
    return request<{ orders: Order[]; pagination: Pagination }>('GET', '/orders', undefined, { params });
  },

  async getOrder(id: string) {
    return request<{ order: Order }>('GET', `/orders/${id}`);
  },

  async cancelOrder(id: string) {
    return request<{ order: Order }>('POST', `/orders/${id}/cancel`);
  },

  /** Report a problem with one seller's part of an order. */
  async reportOrderProblem(id: string, data: { sellerOrderId: string; reason: string; description: string }) {
    return request<unknown>('POST', `/orders/${id}/disputes`, data);
  },

  async trackOrder(orderNumber: string) {
    return request<{ order: TrackingOrder }>('GET', `/orders/track/${orderNumber}`);
  },
};

export const paymentsApi = {
  /** Pay for an unpaid order (again): answers with Paystack's page to send the customer to. */
  async startPayment(orderId: string, channel?: PaymentChannel) {
    return request<PaystackStart>('POST', '/payments/paystack/initialize', { orderId, ...(channel && { channel }) });
  },

  /** What checkout offers: pay on delivery may be off, or limited to smaller orders */
  async getPaymentOptions() {
    return request<{ payOnDelivery: { enabled: boolean; maxOrderInPesewas: number | null }; paymentWindowMinutes: number }>(
      'GET',
      '/payments/methods',
    );
  },

  async verifyPaystackPayment(reference: string) {
    return request<PaystackVerification>('GET', `/payments/paystack/verify/${encodeURIComponent(reference)}`);
  },
};

export const addressesApi = {
  async getAddresses() {
    return request<{ addresses: Address[] }>('GET', '/addresses');
  },

  async createAddress(data: CreateAddressInput) {
    return request<{ address: Address }>('POST', '/addresses', data);
  },

  async updateAddress(id: string, data: Partial<CreateAddressInput>) {
    return request<{ address: Address }>('PUT', `/addresses/${id}`, data);
  },

  async deleteAddress(id: string) {
    return request<void>('DELETE', `/addresses/${id}`);
  },

  async setDefaultAddress(id: string) {
    return request<{ address: Address }>('PATCH', `/addresses/${id}/default`);
  },
};

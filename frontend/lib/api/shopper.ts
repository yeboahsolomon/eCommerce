import { request } from './client';
import type { Pagination, ReviewInput } from '../../types';
import type { SellerOrderCloseResult } from '../../types/seller';

// Product questions, stock alerts, returns, review votes/replies, notifications.

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  linkUrl: string | null;
  createdAt: string;
}

export interface ProductQuestion {
  id: string;
  question: string;
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
  askedBy: string;
  isMine: boolean;
}

export interface SellerQuestion {
  id: string;
  question: string;
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
  user: { firstName: string };
  product: { name: string; slug: string };
}

export interface MyReview {
  id: string;
  rating: number;
  title: string | null;
  comment: string | null;
  images: string[];
  isVerifiedPurchase: boolean;
  /** An admin took it off the store */
  hidden: boolean;
  sellerReply: string | null;
  createdAt: string;
  product: { id: string; name: string; slug: string; image: string | null };
}

export interface MyReviewOverview {
  /** Received, not reviewed yet */
  waiting: { id: string; name: string; slug: string; image: string | null }[];
  stores: {
    sellerId: string;
    rating: number;
    comment: string | null;
    hidden: boolean;
    createdAt: string;
    seller: { businessName: string; slug: string };
  }[];
}

/** What the customer already wrote about the products and sellers of one order. */
export interface OrderReviews {
  products: { id: string; productId: string; rating: number; title: string | null; comment: string | null; images: string[] }[];
  stores: { sellerId: string; rating: number; comment: string | null }[];
}

export interface SellerProductReview {
  id: string;
  rating: number;
  title: string | null;
  comment: string | null;
  images: string[];
  isVerifiedPurchase: boolean;
  sellerReply: string | null;
  createdAt: string;
  user: { firstName: string };
  product: { name: string; slug: string };
}

export type ReturnStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'REFUNDED' | 'CANCELLED';

export interface SellerReturn {
  id: string;
  reason: string;
  details: string;
  status: ReturnStatus;
  sellerNote: string | null;
  createdAt: string;
  /** Refunded, or due while the return is open; null when nothing was refunded */
  refundInPesewas: number | null;
  items: { id: string; productName: string; variantName: string | null; quantity: number; productImage: string | null }[];
  order: { orderNumber: string; shippingFullName: string; shippingPhone: string };
}

export const shopperApi = {
  // Notifications
  async getNotifications(params?: { page?: number; limit?: number }) {
    return request<{ notifications: AppNotification[]; unreadCount: number; pagination: Pagination }>(
      'GET', '/notifications', undefined, { params });
  },
  async markNotificationRead(id: string) {
    return request<unknown>('PUT', `/notifications/${id}/read`);
  },
  async markAllNotificationsRead() {
    return request<unknown>('PUT', '/notifications/mark-all-read');
  },

  // Questions
  async getProductQuestions(productId: string, params?: { page?: number; limit?: number }) {
    return request<{ questions: ProductQuestion[]; pagination: Pagination }>(
      'GET', `/questions/product/${productId}`, undefined, { params });
  },
  async askQuestion(productId: string, question: string) {
    return request<{ id: string }>('POST', `/questions/product/${productId}`, { question });
  },
  async deleteQuestion(id: string) {
    return request<unknown>('DELETE', `/questions/${id}`);
  },
  async getSellerQuestions(params?: { page?: number; unanswered?: boolean }) {
    return request<{ questions: SellerQuestion[]; unanswered: number; pagination: Pagination }>(
      'GET', '/questions/seller', undefined, { params });
  },
  async answerQuestion(id: string, answer: string) {
    return request<unknown>('PUT', `/questions/${id}/answer`, { answer });
  },

  // Stock alerts ("" = the product itself, otherwise an option's name)
  async getStockAlerts(productId: string) {
    return request<{ variantNames: string[] }>('GET', `/stock-alerts/${productId}`);
  },
  async addStockAlert(productId: string, variantName = '') {
    return request<unknown>('POST', '/stock-alerts', { productId, variantName });
  },
  async removeStockAlert(productId: string, variantName = '') {
    return request<unknown>('DELETE', '/stock-alerts', { productId, variantName });
  },

  // Returns
  async requestReturn(orderId: string, data: { sellerOrderId: string; reason: string; details: string; items: { orderItemId: string; quantity: number }[] }) {
    return request<{ id: string; status: ReturnStatus }>('POST', `/orders/${orderId}/returns`, data);
  },
  async cancelReturn(orderId: string, returnId: string) {
    return request<unknown>('POST', `/orders/${orderId}/returns/${returnId}/cancel`);
  },
  async getSellerReturns(params?: { page?: number; status?: ReturnStatus }) {
    return request<{ returns: SellerReturn[]; pagination: Pagination }>('GET', '/seller/returns', undefined, { params });
  },
  async answerReturn(id: string, data: { status: 'APPROVED' | 'REJECTED'; note: string }) {
    return request<unknown>('PUT', `/seller/returns/${id}`, data);
  },
  /** The items are back: refund the customer for them. */
  async refundReturn(id: string, restock: boolean) {
    return request<SellerOrderCloseResult>('POST', `/seller/returns/${id}/refund`, { restock });
  },

  // Reviews
  async getMyProductReviews(params?: { page?: number; limit?: number }) {
    return request<{ reviews: MyReview[]; pagination: Pagination }>('GET', '/reviews/my-reviews', undefined, { params });
  },
  async getMyReviewOverview() {
    return request<MyReviewOverview>('GET', '/reviews/my-overview');
  },
  async getOrderReviews(orderId: string) {
    return request<OrderReviews>('GET', `/reviews/order/${orderId}`);
  },
  /** Replaces the whole review: an empty title or text is removed. */
  async updateReview(id: string, data: ReviewInput) {
    return request<unknown>('PUT', `/reviews/${id}`, data);
  },
  async deleteReview(id: string) {
    return request<unknown>('DELETE', `/reviews/${id}`);
  },
  async toggleReviewHelpful(id: string) {
    return request<{ helpfulCount: number; votedHelpful: boolean }>('POST', `/reviews/${id}/helpful`);
  },
  async getSellerProductReviews(params?: { page?: number; unanswered?: boolean }) {
    return request<{ reviews: SellerProductReview[]; pagination: Pagination }>(
      'GET', '/reviews/my-products', undefined, { params });
  },
  async replyToReview(id: string, reply: string) {
    return request<unknown>('PUT', `/reviews/${id}/reply`, { reply });
  },
};

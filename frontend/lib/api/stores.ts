import { request } from './client';
import type { Pagination } from '../../types';
import type { PublicStore, SellerReview, SellerReviewSummary, StoreCard } from '../../types/seller';

/** The stores as shoppers see them. A store's products come from `getProducts({ seller: slug })`. */
export const storesApi = {
  async getStores(params?: { page?: number; limit?: number; search?: string; region?: string; sort?: string; following?: boolean }) {
    return request<{ stores: StoreCard[]; pagination: Pagination }>('GET', '/stores', undefined, { params });
  },

  async getStore(slug: string) {
    return request<{ store: PublicStore }>('GET', `/stores/${encodeURIComponent(slug)}`);
  },

  async getStoreReviews(storeId: string, params: { page: number; limit: number }) {
    return request<{ reviews: SellerReview[]; summary: SellerReviewSummary; pagination: Pagination }>('GET', `/reviews/seller/${storeId}`, undefined, { params });
  },

  async getFollowStatus(slug: string) {
    return request<{ following: boolean; isOwner: boolean }>('GET', `/stores/${slug}/follow`);
  },

  async followStore(slug: string) {
    return request<void>('PUT', `/stores/${slug}/follow`);
  },

  async unfollowStore(slug: string) {
    return request<void>('DELETE', `/stores/${slug}/follow`);
  },
};

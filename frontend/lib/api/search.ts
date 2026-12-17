import { request, type ApiResponse } from './client';
import type { AxiosError } from 'axios';
import type { ProductReviewPage, ReviewInput, SearchResult, SearchSuggestion, Pagination, ProductQueryParams } from '../../types';
import { axiosInstance } from '../axios';

export const reviewsApi = {
  async getProductReviews(
    productId: string,
    params?: { page?: number; limit?: number; sort?: string; rating?: number; photos?: boolean },
  ) {
    return request<ProductReviewPage>('GET', `/reviews/product/${productId}`, undefined, { params });
  },

  async submitReview(productId: string, data: ReviewInput) {
    return request<{ id: string }>('POST', `/reviews/product/${productId}`, data);
  },

  async reportReview(id: string, data: { reason: string; description?: string }) {
    return request<unknown>('POST', `/reviews/${id}/report`, data);
  },

  async getSellerRating(sellerId: string) {
    return request<{ summary: { averageRating: number; totalReviews: number } }>(
      'GET', `/reviews/seller/${sellerId}`, undefined, { params: { limit: 1 } });
  },

  async submitSellerReview(sellerId: string, data: { rating: number; comment?: string }) {
    return request<unknown>('POST', `/reviews/seller/${sellerId}`, data);
  },

  async updateSellerReview(sellerId: string, data: { rating: number; comment?: string }) {
    return request<unknown>('PUT', `/reviews/seller/${sellerId}`, data);
  },

  async deleteSellerReview(sellerId: string) {
    return request<unknown>('DELETE', `/reviews/seller/${sellerId}`);
  },
};

export const searchApi = {
  async search(query: string, params?: ProductQueryParams) {
    return request<{ results: SearchResult[]; pagination: Pagination }>('GET', '/search', undefined, { params: { q: query, ...params } });
  },

  async getSearchSuggestions(query: string) {
    return request<{ suggestions: SearchSuggestion[] }>('GET', '/search/suggestions', undefined, { params: { q: query } });
  },

  async getPopularSearches() {
    return request<{ popular: { text: string; slug: string }[] }>('GET', '/search/popular');
  },
};

export interface UploadedImage {
  url: string;
  fileId: string;
  publicId: string;
}

export const uploadsApi = {
  async uploadImage(file: File, type: 'product' | 'avatar' | 'banner' | 'review' = 'product'): Promise<ApiResponse<UploadedImage>> {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('type', type);

    try {
      const response = await axiosInstance.post<ApiResponse<UploadedImage>>('/upload/image', formData, {
        headers: {
          'Content-Type': undefined,
        }
      });
      return response.data;
    } catch (err) {
      const error = err as AxiosError<{ message?: string }>;
      console.error('Upload error:', error);
      return { success: false, message: error.response?.data?.message || 'Upload failed' };
    }
  },
};

/**
 * Product image management via R2 presigned uploads.
 * These throw on failure (callers wrap them in try/catch).
 */
export const productImagesApi = {
  async getUploadUrl(productId: string, fileName: string, fileType: string) {
    const res = await axiosInstance.post('/upload/url', { productId, fileName, fileType });
    return res.data.data as { uploadUrl: string; storageKey: string; publicUrl: string };
  },

  async saveImageMetadata(
    productId: string,
    data: { storageKey: string; fileSize: number; mimeType: string; isPrimary: boolean },
  ) {
    const res = await axiosInstance.post('/upload/persist', { productId, ...data });
    return res.data.data.image;
  },

  async deleteProductImage(imageId: string) {
    const res = await axiosInstance.delete(`/upload/${imageId}`);
    return res.data;
  },
};

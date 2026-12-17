import { request } from './client';
import type { Product, Category, Pagination, ProductQueryParams, CreateProductInput, UpdateProductInput, DealOfTheDay, HomepageFeeds, FlashSalesPageData, ProductFacets } from '../../types';

export const productsApi = {
  async getProducts(params?: ProductQueryParams) {
    return request<{ products: Product[]; pagination: Pagination }>('GET', '/products', undefined, { params });
  },

  /** Report a listing to the admins. */
  async reportProduct(id: string, data: { reason: string; description?: string }) {
    return request<unknown>('POST', `/products/${id}/report`, data);
  },

  /** Filter options (regions, sellers, price range) for a listing */
  async getProductFacets(params?: { category?: string; search?: string; seller?: string }) {
    return request<ProductFacets>('GET', '/products/facets', undefined, { params });
  },

  async getProduct(idOrSlug: string) {
    return request<{ product: Product }>('GET', `/products/${idOrSlug}`);
  },

  async getRelatedProducts(idOrSlug: string) {
    return request<Product[]>('GET', `/products/${idOrSlug}/related`);
  },

  async getFeaturedProducts(limit = 8) {
    return request<{ products: Product[] }>('GET', '/products', undefined, { params: { featured: true, limit } });
  },

  async getDealOfTheDay() {
    return request<DealOfTheDay | null>('GET', '/products/deal-of-the-day');
  },

  async getHomepageFeeds() {
    return request<HomepageFeeds>('GET', '/products/homepage-feeds');
  },

  async getFlashSales(page: number = 1, limit: number = 20) {
    return request<FlashSalesPageData>('GET', '/products/flash-sales', undefined, { params: { page, limit } });
  },

  async createProduct(data: CreateProductInput) {
    return request<{ product: Product }>('POST', '/products', data);
  },

  async updateProduct(id: string, data: UpdateProductInput) {
    return request<{ product: Product }>('PUT', `/products/${id}`, data);
  },

  async deleteProduct(productId: string) {
    return request<void>('DELETE', `/products/${productId}`);
  },
};

/** Featured-collection keys understood by GET /categories/:slug?collection= */
export type CollectionKey = 'new-arrivals' | 'best-sellers' | 'top-rated' | 'trending' | 'deals';

/** Mega-menu data for one category (GET /categories/:slug/menu). */
export interface CategoryMenu {
  category: { id: string; name: string; slug: string };
  subcategories: { id: string; name: string; slug: string; productCount: number }[];
  collections: { key: CollectionKey; label: string; description: string; count: number }[];
  priceBands: { label: string; minPrice?: number; maxPrice?: number; count: number }[];
}

export interface CategoryProductsParams extends ProductQueryParams {
  collection?: CollectionKey;
}

export const categoriesApi = {
  async getCategories() {
    return request<{ categories: Category[] }>('GET', '/categories');
  },

  async getCategoryProducts(slug: string, params?: CategoryProductsParams) {
    return request<{
      category: Category;
      products: Product[];
      pagination: Pagination;
      activeCollection: { key: CollectionKey; label: string } | null;
    }>('GET', `/categories/${slug}`, undefined, { params });
  },

  async getCategoryMenu(slug: string) {
    return request<CategoryMenu>('GET', `/categories/${encodeURIComponent(slug)}/menu`);
  },
};

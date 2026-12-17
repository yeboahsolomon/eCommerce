// ==================== FRONTEND TYPES ====================
// Types matching the backend API responses

// ==================== AUTH ====================

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role: 'BUYER' | 'SELLER' | 'ADMIN' | 'SUPERADMIN';
  status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  avatarUrl?: string | null;
  emailVerified: boolean;
  phoneVerified?: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ProductVariant {
  id: string;
  name: string;
  sku?: string;
  priceInPesewas?: number;
  comparePriceInPesewas?: number;
  stockQuantity: number;
  lowStockThreshold: number;
  weightInGrams?: number;
  options?: Record<string, string>;
}

// ==================== PRODUCTS ====================

export interface Product {
  id: string;
  name: string;
  slug: string;
  description?: string;
  priceInPesewas: number;
  comparePriceInPesewas?: number;
  /** Convenience copies the API adds next to the pesewas fields */
  priceInCedis?: number;
  comparePriceInCedis?: number | null;
  categoryId?: string;
  /** Seller-set flat delivery fee; null/undefined = calculated at checkout */
  deliveryFeeInPesewas?: number | null;
  discountPercentage?: number;
  image: string | null;
  images?: ProductImage[];
  category: Category;
  averageRating: number;
  reviewCount: number;
  inStock: boolean;
  stockQuantity?: number;
  /** Only in the seller's own view */
  lowStockThreshold?: number;
  sku?: string | null;
  weightInGrams?: number | null;
  views?: number;
  salesCount?: number;
  /** false = seller doesn't count stock (unlimited) */
  trackInventory?: boolean;
  allowBackorder?: boolean;
  isFeatured: boolean;
  isActive?: boolean;
  /** Taken off the store by an admin: the seller can't show it again */
  hiddenByAdmin?: boolean;
  hasVariants?: boolean;
  variants?: ProductVariant[];
  metaTitle?: string;
  metaDescription?: string;
  seller?: {
    id: string;
    businessName: string;
    ghanaRegion?: string;
    businessAddress?: string;
    logoUrl?: string;
    slug?: string;
    isVerified?: boolean;
  };
  updatedAt?: string;
}

export interface ProductImage {
  id: string;
  url: string;
  altText?: string;
  isPrimary: boolean;
}

// ==================== CATEGORIES ====================

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  imageUrl?: string;
  parentId?: string;
  children?: Category[];
  productCount?: number;
}

// ==================== CART ====================

export interface CartItem {
  id: string;
  productId: string;
  variantId?: string;
  variant?: Partial<ProductVariant> & { priceInCedis?: number; };
  quantity: number;
  priceAtAddInCedis: number;
  product: {
    id: string;
    name: string;
    slug: string;
    priceInPesewas: number;
    priceInCedis?: number;
    image: string | null;
    inStock: boolean;
    stockQuantity: number;
    seller?: {
      id: string;
      businessName: string;
    };
  };
}

export interface Cart {
  id: string;
  items: CartItem[];
  itemCount: number;
  subtotalInCedis: number;
}

// ==================== CHECKOUT ====================

/** One seller's package in POST /checkout/calculate. Money in pesewas unless named InCedis. */
export interface SellerPackageQuote {
  sellerId: string;
  subtotal: number;
  shipping: number;
  shippingInCedis: number;
  flatFeeInPesewas: number;
  calculatedFeeInPesewas: number;
  total: number;
  zone: string;
  zoneName: string;
  estimatedDays: string;
}

export interface CheckoutQuote {
  subtotal: number;
  shipping: number;
  total: number;
  sellers: SellerPackageQuote[];
  subtotalInCedis: number;
  shippingInCedis: number;
  totalInCedis: number;
  discountInCedis?: number;
  /** The coupon that was applied, or why the code sent can't be used */
  coupon?: { code: string; discountInPesewas: number } | null;
  couponError?: string | null;
}

// ==================== WISHLIST ====================

export interface WishlistItem {
  id: string;
  productId: string;
  note?: string;
  addedAt: string;
  product: {
    id: string;
    name: string;
    slug: string;
    priceInPesewas: number;
    comparePriceInPesewas?: number;
    /** Some responses carry the price in cedis as well */
    priceInCedis?: number;
    comparePriceInCedis?: number | null;
    image: string | null;
    category: Category;
    inStock: boolean;
    averageRating: number;
  };
}

export interface Wishlist {
  id: string;
  itemCount: number;
  items: WishlistItem[];
}

// ==================== ORDERS ====================

export type OrderStatus =
  | 'PENDING'
  | 'PAYMENT_PENDING'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'PARTIALLY_SHIPPED'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'FAILED';

export interface OrderItem {
  id: string;
  productId: string;
  variantId?: string;
  variantName?: string;
  productName: string;
  productSlug: string;
  productImage?: string;
  quantity: number;
  unitPriceInCedis: number;
  totalPriceInCedis: number;
  sellerOrderId?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalInCedis: number;
  shippingInCedis: number;
  discountInCedis: number;
  totalInCedis: number;
  /** In order lists, which leave out the items themselves */
  itemCount?: number;
  items: OrderItem[];
  shippingAddress: {
    fullName: string;
    phone: string;
    region: string;
    city: string;
    streetAddress: string;
  };
  payment?: {
    status: string;
    method: string;
    reference?: string;
  };
  createdAt: string;
  confirmedAt?: string;
  shippedAt?: string;
  deliveredAt?: string;
  trackingNumber?: string;
  sellerOrders?: {
    id: string;
    status: string;
    seller?: {
      businessName: string;
      slug: string;
    };
  }[];
}

// ==================== REVIEWS ====================

export interface Review {
  id: string;
  rating: number;
  title?: string;
  comment?: string;
  /** Photos the customer added */
  images: string[];
  isVerifiedPurchase: boolean;
  createdAt: string;
  editedAt: string | null;
  sellerReply: string | null;
  sellerRepliedAt: string | null;
  helpfulCount: number;
  /** The signed-in shopper's own vote / own review */
  votedHelpful: boolean;
  isMine: boolean;
  user: {
    id: string;
    name: string;
    avatar?: string;
  };
}

export interface ReviewSummary {
  averageRating: number;
  totalReviews: number;
  withPhotos: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

/** What a customer can change in their review. */
export interface ReviewInput {
  rating: number;
  title?: string;
  comment?: string;
  images?: string[];
}

export interface ProductReviewPage {
  reviews: Review[];
  summary: ReviewSummary;
  /** The signed-in shopper's own review, on whichever page it is */
  mine: { id: string; rating: number; title: string | null; comment: string | null; images: string[]; hidden: boolean } | null;
  /** They received this product and haven't reviewed it yet */
  canReview: boolean;
  /** The viewer sells it, so they can't review it */
  isOwnProduct: boolean;
  pagination: Pagination;
}

// ==================== SEARCH ====================

export type SearchSort = 'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'rating' | 'best_selling';

/** GET /search */
export interface SearchResponse {
  query: string;
  products: Product[];
  /** Categories of the matches, with how many each has */
  categories: { slug: string; name: string; count: number }[];
  pagination: Pagination;
}

export interface SearchSuggestion {
  type: 'product' | 'category' | 'store';
  id: string;
  text: string;
  slug: string;
}

// ==================== COUPONS ====================

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderInPesewas: number | null;
  maxDiscountInPesewas: number | null;
  usageLimit: number | null;
  usageCount: number;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  /** Everybody sees the code on the store's page */
  showOnStore: boolean;
  /** false: the sellers whose items are discounted pay for it */
  paidByPlatform: boolean;
  sellerId: string | null;
  seller?: { businessName: string; slug: string } | null;
  createdAt: string;
}

// ==================== ORDER TRACKING ====================

export interface TrackingOrderItem {
  id: string;
  productName: string;
  variantName?: string | null;
  productImage: string | null;
  quantity: number;
  unitPriceInPesewas: number;
}

/** Public view of an order: nothing in it identifies the buyer. */
export interface TrackingOrder {
  orderNumber: string;
  status: OrderStatus;
  totalInPesewas: number;
  shippingCity: string;
  shippingRegion: string;
  createdAt: string;
  updatedAt: string;
  items: TrackingOrderItem[];
}

// ==================== PAGINATION ====================

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
  /** Some lists call it this instead */
  totalPages?: number;
}

// ==================== ADDRESSES ====================

export interface Address {
  id: string;
  label?: string;
  fullName: string;
  phone: string;
  region: string;
  city: string;
  area?: string;
  streetAddress: string;
  gpsAddress?: string;
  isDefault: boolean;
}

// ==================== CONTEXT TYPES ====================

export interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  register: (data: RegisterData) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  updateProfile: (data: Partial<User>) => Promise<{ success: boolean }>;
}

export interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role?: string;
  adminCode?: string;
}

export interface CartContextType {
  cart: Cart | null;
  isLoading: boolean;
  addItem: (productId: string, quantity?: number, product?: Product, variantId?: string) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  itemCount: number;
  subtotal: number;
}

export interface WishlistContextType {
  wishlist: Wishlist | null;
  isLoading: boolean;
  addItem: (productId: string) => Promise<void>;
  removeItem: (productId: string) => Promise<void>;
  isInWishlist: (productId: string) => boolean;
  moveToCart: () => Promise<void>;
  itemCount: number;
}

// ==================== REQUEST PAYLOADS ====================

export interface CreateAddressInput {
  label: string;
  type?: 'HOME' | 'WORK' | 'OTHER';
  fullName: string;
  phone: string;
  region: string;
  city: string;
  area?: string;
  streetAddress: string;
  gpsAddress?: string;
  isDefault?: boolean;
}

export interface CreateOrderInput {
  // Shipping Address
  shippingFullName: string;
  shippingPhone: string;
  shippingRegion: string;
  shippingCity: string;
  shippingArea?: string;
  shippingStreetAddress: string;
  shippingGpsAddress?: string;

  // Contact
  customerEmail: string;
  customerPhone: string;

  // Payment
  paymentMethod: 'MOMO_MTN' | 'MOMO_VODAFONE' | 'MOMO_AIRTELTIGO' | 'CARD' | 'BANK_TRANSFER' | 'CASH_ON_DELIVERY';
  momoPhoneNumber?: string;

  // Delivery
  deliveryMethod?: string;
  deliveryNotes?: string;

  // Coupon
  couponCode?: string;
}

export interface ProductQueryParams {
  page?: number;
  limit?: number;
  category?: string;
  search?: string;
  seller?: string;
  inStock?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: 'priceInPesewas' | 'averageRating' | 'createdAt' | 'name' | 'salesCount';
  order?: 'asc' | 'desc';
  featured?: boolean;
  /** Seller regions, comma-separated */
  region?: string;
  minRating?: number;
  onSale?: boolean;
}

export interface ProductFacets {
  regions: { name: string; count: number }[];
  sellers: { slug: string; name: string; count: number }[];
  /** Only when asked for one store */
  categories?: { slug: string; name: string }[];
  price: { minInPesewas: number; maxInPesewas: number };
}

/** An option as it is saved; `id` is given when it already exists. */
export interface ProductVariantInput {
  id?: string;
  name: string;
  /** null: same price as the product */
  priceInPesewas: number | null;
  stockQuantity: number;
}

export interface CreateProductInput {
  name: string;
  description?: string;
  priceInPesewas: number;
  /** null removes it */
  comparePriceInPesewas?: number | null;
  deliveryFeeInPesewas?: number | null;
  /** Addresses of the pictures, cover first */
  images?: string[];
  /** The full list: options left out are removed */
  variants?: ProductVariantInput[];
  costInPesewas?: number;
  categoryId: string;
  sellerId?: string;
  stockQuantity?: number;
  lowStockThreshold?: number;
  trackInventory?: boolean;
  allowBackorder?: boolean;
  sku?: string | null;
  barcode?: string;
  metaTitle?: string;
  metaDescription?: string;
  isActive?: boolean;
  isFeatured?: boolean;
  weightInGrams?: number | null;
}

export type UpdateProductInput = Partial<CreateProductInput>;

// ==================== DEAL OF THE DAY ====================

export interface DealOfTheDay {
  product: {
    id: string;
    name: string;
    slug: string;
    description?: string;
    priceInPesewas: number;
    priceInCedis: number;
    comparePriceInPesewas: number;
    comparePriceInCedis: number;
    image: string | null;
    images?: ProductImage[];
    category: Category;
    seller?: {
      id: string;
      businessName: string;
      slug: string;
      logoUrl?: string;
    };
    averageRating: number;
    reviewCount: number;
    stockQuantity: number;
    salesCount: number;
  };
  deal: {
    discountPercentage: number;
    savingsInPesewas: number;
    savingsInCedis: number;
    endsAt: string;
    stockAvailable: number;
    stockSold: number;
    soldPercentage: number;
  };
}

// ==================== HOMEPAGE FEEDS ====================

export interface CategoryPick {
  category: {
    id: string;
    name: string;
    slug: string;
  };
  products: Product[];
}

export interface HomepageFeeds {
  trending: Product[];
  bestSellers: Product[];
  topDeals: Product[];
  flashSales: Product[];
  newArrivals: Product[];
  topRated: Product[];
  categoryPicks: CategoryPick[];
}

// ==================== FLASH SALES ====================

export interface FlashSalesPageData {
  products: Product[];
  topPicks: Product[];
  pagination: Pagination;
}


// Response shapes of the seller API (backend/src/routes/seller.routes.ts,
// payout.routes.ts, reviews.routes.ts). Dates arrive as ISO strings.

import type { ApplicationStatus } from './admin';

export type MobileMoneyProvider = 'MTN' | 'TELECEL' | 'AIRTELTIGO';

/** GET /seller/application-status (the applicant's latest application). */
export interface MySellerApplication {
  id: string;
  status: ApplicationStatus;
  storeName: string;
  businessType: 'INDIVIDUAL' | 'BUSINESS';
  ghanaRegion: string;
  rejectionReason: string | null;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
}

/** The seller's own view of their store. */
export interface SellerProfileBase {
  id: string;
  userId: string;
  businessName: string;
  slug: string;
  businessPhone: string;
  businessEmail: string | null;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  businessAddress: string | null;
  ghanaRegion: string | null;
  isVerified: boolean;
  verifiedAt: string | null;
  mobileMoneyNumber: string | null;
  mobileMoneyProvider: MobileMoneyProvider | string | null;
  mobileMoneyName: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  twitter: string | null;
  /** Prisma Decimal: serialised as a string */
  commissionRate: number | string;
  isActive: boolean;
  isPaused: boolean;
  pauseMessage: string | null;
  emailNewOrders: boolean;
  emailLowStock: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Body of PUT /seller/me. An empty text clears the field. */
export type SellerProfileUpdate = Partial<{
  businessName: string;
  businessPhone: string;
  businessEmail: string;
  businessAddress: string;
  ghanaRegion: string;
  description: string;
  logoUrl: string;
  bannerUrl: string;
  website: string;
  instagram: string;
  facebook: string;
  twitter: string;
  isPaused: boolean;
  pauseMessage: string;
  emailNewOrders: boolean;
  emailLowStock: boolean;
}>;

/** Body of PUT /seller/payout-account, with a proof of identity */
export interface PayoutAccount {
  mobileMoneyProvider: MobileMoneyProvider;
  mobileMoneyNumber: string;
  mobileMoneyName: string;
}

/** GET /seller/me */
export interface SellerProfile extends SellerProfileBase {
  /** Pesewas */
  wallet: { currentBalance: number; pendingBalance: number; totalEarned: number; totalWithdrawn: number } | null;
}

/** GET /seller/:slug: what shoppers may see */
export interface PublicSellerProfile
  extends Pick<
    SellerProfileBase,
    | 'id' | 'businessName' | 'slug' | 'description' | 'logoUrl' | 'bannerUrl' | 'ghanaRegion' | 'isVerified'
    | 'website' | 'instagram' | 'facebook' | 'twitter' | 'isPaused' | 'pauseMessage' | 'createdAt'
  > {
  _count: { products: number; reviews: number };
}

/** GET /seller/wallet. Amounts in cedis. */
export interface SellerWallet {
  currentBalance: number;
  pendingBalance: number;
  totalEarned: number;
  totalWithdrawn: number;
}

export interface WalletHistoryItem {
  id: string;
  type: string;
  /** Cedis */
  amount: number;
  description: string | null;
  status: string;
  createdAt: string;
}

/** POST /payouts/request */
export interface PayoutRequestResult {
  payoutId: string;
  /** Cedis */
  amount: number;
  destination: string;
  status: string;
}

/** GET /reviews/seller/:sellerId */
export interface SellerReview {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  user: { id: string; name: string; avatar: string | null };
}

export interface SellerReviewSummary {
  averageRating: number;
  totalReviews: number;
}

// ==================== SELLER ORDERS ====================

export interface SellerOrderItem {
  id: string;
  quantity: number;
  /** Sent back and refunded */
  returnedQuantity?: number;
  /** Unit price, pesewas */
  price: number;
  product?: { name: string; images: string[] };
}

/** One seller's part of a customer order (GET /seller/orders, /seller/stats). */
export interface SellerOrderSummary {
  /** SellerOrder id */
  id: string;
  orderNumber: string;
  status: string;
  createdAt: string;
  /** Pesewas; lowered when items are returned */
  totalAmount: number;
  /** Pesewas, part of totalAmount */
  deliveryFee?: number;
  /** Coupon discount taken off, pesewas */
  discount?: number;
  shippingMethod?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  items: SellerOrderItem[];
  address?: {
    fullName: string;
    phone: string;
    streetAddress: string;
    city: string;
    region: string;
  };
}

/** Result of a seller cancelling or refunding their part of an order. */
export interface SellerOrderCloseResult {
  sellerOrderId: string;
  /** DELIVERED when only some returned items were refunded */
  status: 'CANCELLED' | 'REFUNDED' | 'DELIVERED';
  /** The customer's whole order; closed once every seller's part is. */
  orderStatus: string;
  /** Pesewas returned to the customer for this seller's part */
  refundedInPesewas: number;
  /** ORIGINAL_PAYMENT: refunded via Paystack; MOBILE_MONEY: sent to the customer's MoMo number; NONE: nothing had been paid */
  refund: 'ORIGINAL_PAYMENT' | 'MOBILE_MONEY' | 'NONE';
  restocked: boolean;
}

export interface SellerDashboardStats {
  stats: {
    /** Pesewas */
    totalSales: number;
    salesGrowth: number;
    totalOrders: number;
    ordersGrowth: number;
    activeProducts: number;
    productsGrowth: number;
    rating: number;
    ratingCount: number;
  };
  recentOrders: SellerOrderSummary[];
  /** Sales per weekday, pesewas */
  salesChart: { name: string; sales: number }[];
}

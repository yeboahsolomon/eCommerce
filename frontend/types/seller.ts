// Response shapes of the seller API (backend/src/routes/seller.routes.ts,
// payout.routes.ts, reviews.routes.ts). Dates arrive as ISO strings.

import type { Coupon } from './index';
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
  /** The name the network has for the number, when Paystack could check it */
  mobileMoneyVerifiedName?: string | null;
  /** Paystack confirmed the number is registered to mobileMoneyName */
  payoutAccountVerified?: boolean;
  /** When the payout account last changed: payouts wait a day after */
  payoutAccountChangedAt?: string | null;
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

/** GET /stores */
export interface StoreCard
  extends Pick<SellerProfileBase, 'id' | 'businessName' | 'slug' | 'description' | 'logoUrl' | 'bannerUrl' | 'ghanaRegion' | 'isVerified' | 'isPaused' | 'createdAt'> {
  _count: { products: number; followers: number };
  rating: SellerReviewSummary;
}

export type StoreCoupon = Pick<Coupon, 'code' | 'discountType' | 'discountValue' | 'minOrderInPesewas' | 'maxDiscountInPesewas' | 'expiresAt'>;

/** GET /stores/:slug: what shoppers may see */
export interface PublicStore extends StoreCard, Pick<SellerProfileBase, 'website' | 'instagram' | 'facebook' | 'twitter' | 'pauseMessage'> {
  coupons: StoreCoupon[];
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
  /** false: for information, or only moved from on hold to available */
  changesTotal: boolean;
  createdAt: string;
}

export type PayoutStatus = 'PENDING' | 'PROCESSING' | 'PAID' | 'FAILED' | 'CANCELLED';

/** GET /payouts: a payout the seller asked for */
export interface SellerPayout {
  id: string;
  /** Cedis */
  amount: number;
  status: PayoutStatus;
  destinationNumber: string | null;
  destinationNetwork: string | null;
  destinationName: string | null;
  processedAt: string | null;
  notes: string | null;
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
  /** The size, colour or other option the customer chose */
  variantName?: string | null;
  sku?: string | null;
  product?: { name: string; images: string[] };
}

/** One seller's part of a customer order (GET /seller/orders). */
export interface SellerOrderSummary {
  /** SellerOrder id */
  id: string;
  orderNumber: string;
  status: 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'REFUNDED';
  /** The customer hasn't paid: nothing to do yet */
  awaitingPayment: boolean;
  /** The seller collects totalAmount in cash */
  payOnDelivery: boolean;
  createdAt: string;
  shippedAt?: string | null;
  deliveredAt?: string | null;
  /** Pesewas; lowered when items are returned */
  totalAmount: number;
  /** Pesewas, part of totalAmount */
  deliveryFee?: number;
  /** Coupon discount taken off, pesewas */
  discount?: number;
  /** Pesewas */
  platformFee: number;
  /** What the seller keeps, pesewas */
  earnings: number;
  shippingMethod?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  items: SellerOrderItem[];
  address?: {
    fullName: string;
    phone: string;
    streetAddress: string;
    area?: string | null;
    city: string;
    region: string;
    gpsAddress?: string | null;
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

/** GET /seller/stats?days= */
export interface SellerOverview {
  days: number;
  /** `change`: whole percent against the period before; null when that had nothing */
  sales: { totalInPesewas: number; change: number | null };
  orders: { total: number; change: number | null };
  averageOrderInPesewas: number;
  rating: { average: number; count: number };
  wallet: { availableInPesewas: number; pendingInPesewas: number };
  activeProducts: number;
  /** One entry per day, oldest first; `date` is YYYY-MM-DD */
  series: { date: string; salesInPesewas: number; orders: number }[];
  bestSellers: { productId: string; productName: string; productImage: string | null; unitsSold: number; /** Cedis */ revenue: number }[];
}

/** GET /seller/tasks: how many of each wait for the seller */
export interface SellerTasks {
  newOrders: number;
  toShip: number;
  returnRequests: number;
  questions: number;
  outOfStock: number;
  lowStock: number;
}

// ==================== SELLER COUPONS ====================

/** A coupon the store runs itself. */
export type SellerCoupon = Pick<
  Coupon,
  | 'id' | 'code' | 'discountType' | 'discountValue' | 'minOrderInPesewas' | 'maxDiscountInPesewas'
  | 'usageLimit' | 'usageCount' | 'startsAt' | 'expiresAt' | 'isActive' | 'showOnStore' | 'createdAt'
>;

/** Body of POST and PUT /seller/coupons */
export interface SellerCouponInput {
  code?: string;
  discountType: Coupon['discountType'];
  /** Percent, or pesewas for a fixed amount */
  discountValue: number;
  minOrderInPesewas: number | null;
  maxDiscountInPesewas: number | null;
  usageLimit: number | null;
  expiresAt: string | null;
  showOnStore: boolean;
}

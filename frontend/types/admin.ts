// Response shapes of the super-admin API (backend/src/routes/admin*, payout.routes).
// Dates arrive as ISO strings. Money is in cedis unless the name says Pesewas.

import type { Pagination } from './index';

export type ApplicationStatus = 'PENDING' | 'REVIEWING' | 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED';

// ==================== DASHBOARD ====================

export interface RecentApplicationSummary {
  id: string;
  storeName: string;
  applicantName: string;
  email: string;
  status: ApplicationStatus;
  ghanaRegion: string;
  createdAt: string;
}

export interface AdminDashboardStats {
  totalRevenue: number;
  monthlyRevenue: number;
  revenueChangePercent: number;
  totalOrders: number;
  ordersThisMonth: number;
  ordersToday: number;
  pendingOrders: number;
  ordersChangePercent: number;
  activeSellers: number;
  activeProducts: number;
  totalUsers: number;
  pendingApplications: number;
  lowStockProducts: number;
  recentApplications: RecentApplicationSummary[];
}

/** Counts for the admin navigation badges. */
export interface AdminBadges {
  pendingApplications: number;
  openDisputes: number;
  pendingPayouts: number;
  reportedReviews: number;
  paymentAlerts: number;
}

export type PaymentAlertKind =
  | 'UNMATCHED_PAYMENT'
  | 'DOUBLE_PAYMENT'
  | 'AMOUNT_MISMATCH'
  | 'LATE_REFUND_FAILED'
  | 'MISSING_AT_PAYSTACK';

/** A payment problem waiting for a person (see /admin/payment-alerts). */
export interface PaymentAlert {
  id: string;
  kind: PaymentAlertKind;
  reference: string;
  paymentId: string | null;
  orderId: string | null;
  orderNumber: string | null;
  amountInPesewas: number | null;
  message: string;
  resolvedAt: string | null;
  resolution: string | null;
  createdAt: string;
  canRefund: boolean;
}

export type PaymentAlertStatus = 'open' | 'resolved' | 'all';

export type AdminReviewKind = 'products' | 'stores';

/** A product review or a store rating, as the moderation page shows it. */
export interface AdminReview {
  id: string;
  rating: number;
  title: string | null;
  comment: string | null;
  images: string[];
  sellerReply: string | null;
  visible: boolean;
  createdAt: string;
  customer: { id: string; name: string };
  /** The product or store, and its page in the shop */
  subject: { name: string; link: string };
  seller: { id: string; name: string } | null;
  /** Not settled yet */
  reports: { reason: string; description: string | null; by: string; date: string }[];
}

/** A category as the admin sees it (hidden ones included). */
export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  isActive: boolean;
  productCount: number;
}

export interface AdminCategoryInput {
  name: string;
  description?: string;
  parentId?: string | null;
  isActive?: boolean;
}

/** A product as the admin products list shows it (hidden ones included). */
export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  priceInPesewas: number;
  priceInCedis: number;
  stockQuantity: number;
  lowStockThreshold: number;
  trackInventory: boolean;
  /** Stock is then kept per option, by the seller */
  hasVariants: boolean;
  isActive: boolean;
  hiddenByAdmin: boolean;
  createdAt: string;
  image: string | null;
  category: { name: string } | null;
  seller: { id: string; businessName: string; slug: string } | null;
}

export interface AdminRecentOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail?: string;
  status: string;
  totalInCedis: number;
  createdAt: string;
}

// ==================== NOTIFICATIONS ====================

export interface AdminNotification {
  /** "<type>:<record id>" */
  key: string;
  type: 'order' | 'application' | 'payout' | 'dispute' | 'report' | 'payment';
  title: string;
  message: string;
  link: string;
  urgent: boolean;
  createdAt: string;
  read: boolean;
}

/** Work waiting right now, e.g. "3 payouts waiting for approval". */
export interface AdminAction {
  id: string;
  severity: 'critical' | 'attention';
  title: string;
  message: string;
  count: number;
  link: string;
}

export interface AdminSearchResults {
  orders: { id: string; orderNumber: string; shippingFullName: string; status: string; totalInPesewas: number }[];
  sellers: { id: string; businessName: string; user: { firstName: string; lastName: string } }[];
  products: { id: string; name: string; seller: { businessName: string } | null }[];
  users: { id: string; firstName: string; lastName: string; email: string }[];
}

export interface AdminNotifications {
  /** When the list was made: "mark all as read" covers everything up to here. */
  asOf: string;
  unreadCount: number;
  activity: AdminNotification[];
  actions: AdminAction[];
}

// ==================== ANALYTICS ====================

export interface SalesChartPoint {
  date: string;
  orders: number;
  revenue: number;
}

export interface SalesChartData {
  period: string;
  days: number;
  chartData: SalesChartPoint[];
}

export interface OrdersByStatus {
  status: string;
  count: number;
}

export interface TopCategory {
  id: string;
  name: string;
  revenue: number;
  quantity: number;
}

export interface SalesByRegion {
  region: string;
  orders: number;
  revenue: number;
}

// ==================== ORDERS ====================

export interface AdminOrderSummary {
  /** Why the risk check flagged the order; null when it didn't */
  riskReason?: string | null;
  id: string;
  orderNumber: string;
  status: string;
  totalInCedis: number;
  totalInPesewas: number;
  customerName: string;
  customerEmail: string;
  itemCount: number;
  paymentStatus?: string;
  paymentMethod?: string;
  createdAt: string;
}

export interface AdminRefund {
  id: string;
  amountInPesewas: number;
  reason: string;
  status: string;
  createdAt: string;
}

export interface AdminOrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  createdAt: string;
  subtotalInPesewas: number;
  shippingFeeInPesewas: number;
  discountInPesewas: number;
  totalInPesewas: number;
  shippingFullName: string;
  shippingPhone: string;
  shippingStreetAddress: string;
  shippingCity: string;
  shippingRegion: string;
  internalRiskFlag: boolean;
  riskReason: string | null;
  user: { id: string; firstName: string; lastName: string; email: string };
  payment: {
    id: string;
    method: string;
    status: string;
    amountInPesewas: number;
    gatewayReference: string | null;
    failureReason: string | null;
    refunds: AdminRefund[];
  } | null;
  sellerOrders: {
    id: string;
    status: string;
    seller: { id: string; businessName: string } | null;
    items: { id: string; productName: string; variantName: string | null; quantity: number; unitPriceInPesewas: number }[];
  }[];
  disputes: { id: string; reason: string; status: string; createdAt: string; seller: { businessName: string } }[];
}

// ==================== SELLER APPLICATIONS ====================

export interface AdminSellerApplication {
  id: string;
  userId: string;
  status: ApplicationStatus;
  storeName: string;
  businessType: 'INDIVIDUAL' | 'BUSINESS';
  businessEmail: string;
  businessPhone: string;
  businessAddress: string;
  ghanaRegion: string;
  /** Masked by the API, e.g. GHA-12345****-0 */
  ghanaCardNumber: string;
  ghanaCardImageUrl: string | null;
  ghanaCardBackImageUrl: string | null;
  businessRegImageUrl: string | null;
  mobileMoneyNumber: string;
  mobileMoneyProvider: string;
  rejectionReason: string | null;
  adminNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    createdAt: string;
    role?: string;
    emailVerified?: boolean;
    _count?: { orders: number };
  };
}

export interface AdminLogEntry {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  timestamp: string;
}

export interface AdminApplicationDetail {
  application: AdminSellerApplication;
  activityLogs: AdminLogEntry[];
}

// ==================== SELLERS ====================

export interface AdminSellerSummary {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  status: string;
  businessName?: string;
  slug?: string;
  sellerId?: string;
  ghanaRegion?: string | null;
  isVerified?: boolean;
  isActive?: boolean;
  /** Prisma Decimal: serialised as a string */
  commissionRate?: number | string;
  productCount: number;
  orderCount: number;
  joinedAt: string;
}

export interface AdminSellerRecentOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  status: string;
  totalInCedis: number;
  createdAt: string;
}

export interface AdminSellerDetail {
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
  mobileMoneyProvider: string | null;
  commissionRate: number | string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    status: string;
    createdAt: string;
    sellerApplications: { id: string; status: ApplicationStatus; createdAt: string }[];
  };
  /** Pesewas */
  wallet: { currentBalance: number; pendingBalance: number; totalEarned: number; totalWithdrawn: number } | null;
  _count: { products: number; sellerOrders: number; reviews: number; payouts: number };
  totalSalesInCedis: number;
  averageRating: number;
  recentOrders: AdminSellerRecentOrder[];
}

// ==================== USERS ====================

export interface AdminUserSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: string;
  status: string;
  emailVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  orderCount: number;
  reviewCount: number;
}

export interface AdminUserDetail extends Omit<AdminUserSummary, 'orderCount' | 'reviewCount'> {
  avatarUrl: string | null;
  _count: { orders: number; reviews: number };
  orders: { id: string; orderNumber: string; status: string; totalInPesewas: number; createdAt: string }[];
  sellerProfile: { id: string; businessName: string; isVerified: boolean; isActive: boolean } | null;
}

// ==================== AUDIT / ACTIVITY ====================

export interface AuditLog {
  id: string;
  adminEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown> | null;
  ipAddress?: string | null;
  createdAt: string;
}

export interface SecurityLog {
  id: string;
  ip: string;
  email: string;
  timestamp: string;
  status: string;
  attempts: number;
}

export interface InventoryLog {
  id: string;
  productId: string;
  productName: string | null;
  action: string;
  quantityChange: number;
  previousQuantity: number;
  newQuantity: number;
  notes: string | null;
  createdAt: string;
}

export interface AuditLogPage<T> {
  logs: T[];
  pagination: Pagination;
}

// ==================== PAYOUTS ====================

export interface AdminPayout {
  id: string;
  /** Cedis */
  amount: number;
  status: string;
  sellerName: string;
  sellerEmail: string;
  businessName: string;
  destinationType: string;
  destinationNumber: string | null;
  destinationNetwork: string | null;
  destinationName: string | null;
  /** Paystack confirmed the number is registered to destinationName */
  destinationVerified?: boolean;
  transactionReference: string | null;
  processedAt: string | null;
  notes: string | null;
  createdAt: string;
}

// ==================== TRANSACTIONS ====================

export interface Transaction {
  id: string;
  referenceId: string;
  customerName: string;
  customerPhone: string;
  amount: number;
  method: 'Paystack' | 'MTN MoMo' | 'Telecel Cash' | 'AirtelTigo' | string;
  status: 'Success' | 'Pending' | 'Failed' | 'Refunded' | 'Partly refunded' | 'Cancelled';
  date: string;
}

export interface TransactionDetail {
  id: string;
  gatewayProvider: string | null;
  gatewayReference: string | null;
  amountInPesewas: number;
  method: string;
  status: Transaction['status'];
  momoPhoneNumber: string | null;
  momoNetwork: string | null;
  cardLast4: string | null;
  cardBrand: string | null;
  failureReason: string | null;
  confirmedAt: string | null;
  createdAt: string;
  refunds: AdminRefund[];
  order: {
    id: string;
    orderNumber: string;
    status: string;
    customerPhone: string | null;
    user: { id: string; firstName: string; lastName: string; email: string };
  };
}

export interface TransactionsSummary {
  /** Paid by customers, less what was refunded */
  receivedInPesewas: number;
  awaitingPaymentInPesewas: number;
  failedTransactions: number;
  successRate: number;
}

// ==================== SETTINGS ====================

/** GET/PUT /admin/settings/profile */
export interface AdminAccount {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  lastLoginAt?: string | null;
}

/** GET/PUT /admin/settings/config (single "global" row) */
export interface PlatformSettings {
  id: string;
  /** The name the super admin set; null: defaultPlatformName is used */
  platformName: string | null;
  /** The APP_NAME setting on the server */
  defaultPlatformName: string;
  /** The tagline the super admin set; null: defaultPlatformTagline is used */
  platformTagline: string | null;
  /** The APP_TAGLINE setting on the server */
  defaultPlatformTagline: string;
  commissionRate: number;
  /** Buyers may choose pay on delivery */
  payOnDeliveryEnabled: boolean;
  /** The largest order total pay on delivery is offered for; null: any */
  payOnDeliveryMaxInPesewas: number | null;
  updatedAt: string;
  updatedBy: string | null;
}

/** GET /admin/settings/sample-data: the demo catalogue the store opened with */
export interface SampleDataStatus {
  products: number;
  /** Of those, how many are in customers' orders and can only be hidden */
  soldProducts: number;
  stores: { businessName: string; isActive: boolean }[];
  coupons: number;
  categories: number;
  /** What has to be settled before it can be removed */
  blockers: string[];
}

export interface RemovedSampleData {
  products: number;
  hiddenProducts: number;
  accounts: number;
  closedAccounts: number;
  coupons: number;
  categories: number;
}

/** GET /admin/auth/sessions */
export interface AdminSessionInfo {
  id: string;
  device: string | null;
  browser: string | null;
  os: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

// ==================== DISPUTES & ANNOUNCEMENTS ====================

export type DisputeStatus = 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED_CUSTOMER' | 'RESOLVED_SELLER' | 'CLOSED';
export type FlagStatus = 'PENDING' | 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN';

export interface Dispute {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  sellerId: string;
  sellerName: string;
  reason: string;
  description: string | null;
  status: DisputeStatus;
  date: string;
}

export interface FlaggedProduct {
  id: string;
  productId: string;
  productName: string;
  productVisible: boolean;
  sellerName: string;
  reason: string;
  description: string | null;
  reportedBy: string;
  status: FlagStatus;
  date: string;
}

export interface Announcement {
  id: string;
  title: string;
  target: 'ALL' | 'BUYERS' | 'SELLERS';
  status: 'ACTIVE' | 'INACTIVE';
  date: string;
  message: string;
  expiresAt?: string | null;
}

export type AnnouncementInput = Pick<Announcement, 'title' | 'message' | 'target'> & Partial<Pick<Announcement, 'status' | 'expiresAt'>>;

// ==================== ADMIN AUTH ====================

export interface AdminUser {
  name: string;
  email: string;
  role: string;
}

/** What the password step of admin sign-in answers: a second factor is always needed. */
export interface AdminLoginStep {
  twoFactorRequired: true;
  /** True when the admin has no authenticator yet and must set one up now. */
  setupRequired: boolean;
}

/** What the admin needs to add the account to an authenticator app. */
export interface TwoFactorSetup {
  qrCodeDataUrl: string;
  manualEntryKey: string;
  issuer: string;
  accountName: string;
}

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesRemaining: number;
}

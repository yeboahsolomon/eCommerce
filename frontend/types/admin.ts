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
  isActive: boolean;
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

// ==================== ALERTS ====================

export interface AdminAlert {
  id: string;
  type: string;
  severity: 'critical' | 'attention' | 'info';
  title: string;
  message: string;
  count: number;
  link: string;
  icon: string;
  timestamp?: string;
}

export interface AdminAlertsSummary {
  critical: AdminAlert[];
  attention: AdminAlert[];
  info: AdminAlert[];
  totalCount: number;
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
  status: 'Success' | 'Pending' | 'Failed';
  date: string;
}

export interface TransactionsSummary {
  totalPaidOutInPesewas: number;
  pendingSettlementsInPesewas: number;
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
  commissionRate: number;
  maintenanceMode: boolean;
  autoApproveSellers: boolean;
  maxProductsPerSeller: number;
  payoutProcessingDays: number;
  updatedAt: string;
  updatedBy: string | null;
}

// Form state of the admin settings page.

export interface AdminProfile {
  name: string;
  email: string;
  phone: string;
  role: string;
  avatar: string;
}

export interface PlatformConfig {
  platformName: string;
  currency: string;
  supportEmail: string;
  supportPhone: string;
  feePercentage: number;
  maintenanceMode: boolean;
  autoApproveSellers: boolean;
}

export interface AdminSessionInfo {
  id: string;
  device?: string | null;
  browser?: string | null;
  os?: string | null;
  ipAddress?: string | null;
  lastSeenAt: string;
  status: string;
  isCurrent?: boolean;
}

// ==================== DISPUTES & ANNOUNCEMENTS ====================

export interface Dispute {
  id: string;
  orderNumber: string;
  customerName: string;
  sellerName: string;
  reason: string;
  status: 'Open' | 'Under Review' | 'Resolved' | 'Escalated' | string;
  date: string;
}

export interface FlaggedProduct {
  id: string;
  productName: string;
  sellerName: string;
  reason: string;
  reportedBy: string;
  status: string;
  date: string;
}

export interface Announcement {
  id: string;
  title: string;
  target: 'ALL' | 'BUYERS' | 'SELLERS' | string;
  status: 'ACTIVE' | 'SCHEDULED' | 'INACTIVE' | 'DRAFT' | string;
  datePosted?: string;
  date?: string;
  message: string;
}

export type AnnouncementInput = Pick<Announcement, 'title' | 'message' | 'target'> & Partial<Pick<Announcement, 'status'>>;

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

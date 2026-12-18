import { Router } from 'express';
import { z } from 'zod';
import { OrderStatus, SellerApplicationStatus, Role, AccountStatus } from '@prisma/client';
import { prisma } from '../config/database.js';
import { logAction } from '../middleware/adminLogger.js';
import { ApiError } from '../middleware/error.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { getActivityLogs } from '../services/admin-activity.service.js';
import { adminDashboardService } from '../services/admin-dashboard.service.js';
import { adminInventoryService } from '../services/admin-inventory.service.js';
import { adminOrderService } from '../services/admin-order.service.js';
import { adminSearch } from '../services/admin-search.service.js';
import { adminSellerService } from '../services/admin-seller.service.js';
import { adminUserService } from '../services/admin-user.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { queryInt, queryOneOf, queryPage, queryText } from '../utils/query-params.js';
import { adminRejectApplicationSchema, adminRequestInfoSchema } from '../utils/validators.js';

const router = Router();

// NOTE: Authentication is applied by the centralized admin router
// in routes/admin/index.ts — do NOT add router.use(requireSuperAdmin) here.
//
// Services throw ApiError for anything the admin can act on (not found, wrong
// state); asyncHandler hands every error to the shared error handler. Each
// service also writes its own audit log entry.

const userStatusSchema = z.object({ status: z.nativeEnum(AccountStatus) });
const suspendSchema = z.object({ reason: z.string().trim().max(1000).optional() });
const commissionSchema = z.object({
  commissionRate: z
    .number()
    .min(0, 'Commission rate must be between 0 and 50')
    .max(50, 'Commission rate must be between 0 and 50'),
});
const notesSchema = z.object({ notes: z.string().trim().max(5000) });
const orderStatusSchema = z.object({
  status: z.nativeEnum(OrderStatus),
  notes: z.string().trim().max(2000).optional(),
});
const stockSchema = z.object({
  stockQuantity: z.number().int().min(0).max(1_000_000),
  reason: z.string().trim().max(500).optional(),
});
const productStatusSchema = z.object({ isActive: z.boolean() });

// ==================== SEARCH (top bar) ====================

router.get('/search', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminSearch(queryText(req.query.q) ?? '') });
}));

// ==================== DASHBOARD OVERVIEW ====================

router.get('/dashboard', asyncHandler(async (_req, res) => {
  const data = await adminDashboardService.getDashboardOverview();
  res.json({ success: true, data });
}));

// Dashboard stats (flattened for frontend compatibility)
router.get('/dashboard/stats', asyncHandler(async (_req, res) => {
  const overview = await adminDashboardService.getDashboardOverview();
  res.json({
    success: true,
    data: {
      totalRevenue: overview.revenue.allTime,
      monthlyRevenue: overview.revenue.thisMonth,
      revenueChangePercent: overview.revenue.growth,
      totalOrders: overview.orders.total,
      ordersThisMonth: overview.orders.thisMonth,
      ordersToday: overview.orders.today,
      pendingOrders: overview.orders.pending,
      ordersChangePercent: overview.orders.growth,
      activeSellers: overview.sellers.active,
      activeProducts: overview.products.active,
      totalUsers: overview.users.total,
      pendingApplications: overview.sellers.pendingApplications,
      lowStockProducts: overview.products.lowStock,
      recentApplications: overview.recentApplications,
    },
  });
}));

// Recent orders for dashboard widget
router.get('/dashboard/recent-orders', asyncHandler(async (req, res) => {
  const orders = await prisma.order.findMany({
    take: queryInt(req.query.limit, 10, 50),
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      totalInPesewas: true,
      createdAt: true,
      user: { select: { firstName: true, lastName: true, email: true } },
    },
  });

  res.json({
    success: true,
    data: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: `${o.user.firstName} ${o.user.lastName}`,
      customerEmail: o.user.email,
      status: o.status,
      totalInCedis: o.totalInPesewas / 100,
      createdAt: o.createdAt,
    })),
  });
}));

// ==================== ANALYTICS ====================

router.get('/analytics/sales-chart', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminDashboardService.getSalesChart(queryText(req.query.period)) });
}));

router.get('/analytics/orders-by-status', asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await adminDashboardService.getOrdersByStatus() });
}));

router.get('/analytics/top-categories', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminDashboardService.getTopCategories(queryInt(req.query.limit, 10, 20)) });
}));

router.get('/analytics/by-region', asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await adminDashboardService.getSalesByRegion() });
}));

router.get('/stats/products', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminDashboardService.getTopProducts(queryInt(req.query.limit, 10, 50)) });
}));

router.get('/stats/sales', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminDashboardService.getSalesStats(queryText(req.query.period)) });
}));

// ==================== USER MANAGEMENT ====================

router.get('/users', asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req);
  const data = await adminUserService.getUsers(
    page,
    limit,
    queryText(req.query.search),
    queryOneOf(req.query.status, Object.values(AccountStatus)),
    queryOneOf(req.query.role, Object.values(Role)),
  );
  res.json({ success: true, data });
}));

router.get('/users/:userId', asyncHandler(async (req, res) => {
  res.json({ success: true, data: { user: await adminUserService.getUserDetail(req.params.userId) } });
}));

router.put('/users/:userId/status', validate(userStatusSchema), asyncHandler(async (req, res) => {
  const { status } = req.body as z.infer<typeof userStatusSchema>;
  const user = await adminUserService.updateUserStatus(req.params.userId, status, req);
  res.json({ success: true, message: `User ${status.toLowerCase()} successfully`, data: user });
}));

// Soft delete: the account is deactivated
router.delete('/users/:userId', asyncHandler(async (req, res) => {
  await adminUserService.deactivateUser(req.params.userId, req);
  res.json({ success: true, message: 'User deactivated successfully' });
}));

// ==================== SELLER MANAGEMENT ====================

router.get('/sellers', asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req);
  const data = await adminSellerService.getSellers(page, limit, queryText(req.query.search), queryText(req.query.status));
  res.json({ success: true, data });
}));

router.get('/sellers/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminSellerService.getSellerDetail(req.params.id) });
}));

router.put('/sellers/:id/suspend', validate(suspendSchema), asyncHandler(async (req, res) => {
  const profile = await adminSellerService.suspendSeller(req.params.id, req.body.reason, req);
  res.json({ success: true, message: `Seller ${profile.businessName} has been suspended.` });
}));

router.put('/sellers/:id/activate', asyncHandler(async (req, res) => {
  const profile = await adminSellerService.activateSeller(req.params.id, req);
  res.json({ success: true, message: `Seller ${profile.businessName} has been activated.` });
}));

router.put('/sellers/:id/commission-rate', validate(commissionSchema), asyncHandler(async (req, res) => {
  const { commissionRate } = req.body as z.infer<typeof commissionSchema>;
  const profile = await adminSellerService.updateCommissionRate(req.params.id, commissionRate, req);
  res.json({ success: true, message: `Commission rate updated to ${commissionRate}%`, data: profile });
}));

// ==================== SELLER APPLICATIONS ====================

router.get('/seller-applications', asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req);
  const data = await adminSellerService.getApplications(
    page,
    limit,
    queryOneOf(req.query.status, Object.values(SellerApplicationStatus)),
    queryText(req.query.search),
  );
  res.json({ success: true, data });
}));

router.get('/seller-applications/:id', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminSellerService.getApplicationDetail(req.params.id, req) });
}));

router.post('/seller-applications/:id/approve', asyncHandler(async (req, res) => {
  const data = await adminSellerService.approveApplication(req.params.id, req);
  res.json({ success: true, message: 'Seller application approved. User is now a seller.', data });
}));

router.post('/seller-applications/:id/reject', validate(adminRejectApplicationSchema), asyncHandler(async (req, res) => {
  const data = await adminSellerService.rejectApplication(req.params.id, req.body.reason, req);
  res.json({ success: true, message: 'Application rejected.', data });
}));

router.post('/seller-applications/:id/request-info', validate(adminRequestInfoSchema), asyncHandler(async (req, res) => {
  const data = await adminSellerService.requestInfo(req.params.id, req.body.notes, req);
  res.json({ success: true, message: 'Info requested from applicant.', data });
}));

router.put('/seller-applications/:id/notes', validate(notesSchema), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminSellerService.updateApplicationNotes(req.params.id, req.body.notes, req) });
}));

// ==================== ORDER MANAGEMENT ====================

router.get('/orders', asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req);
  const data = await adminOrderService.getOrders(
    page,
    limit,
    queryOneOf(req.query.status, [...Object.values(OrderStatus), 'FLAGGED'] as const),
    queryText(req.query.search),
  );
  res.json({ success: true, data });
}));

router.get('/orders/:orderId', asyncHandler(async (req, res) => {
  res.json({ success: true, data: { order: await adminOrderService.getOrderDetail(req.params.orderId) } });
}));

router.put('/orders/:orderId/status', validate(orderStatusSchema), asyncHandler(async (req, res) => {
  const { status, notes } = req.body as z.infer<typeof orderStatusSchema>;
  const order = await adminOrderService.updateOrderStatus(req.params.orderId, status, notes, req);
  res.json({ success: true, message: `Order status updated to ${status}`, data: order });
}));

// ==================== INVENTORY ====================

router.get('/inventory/low-stock', asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await adminInventoryService.getLowStockProducts() });
}));

router.put('/inventory/:productId', validate(stockSchema), asyncHandler(async (req, res) => {
  const { stockQuantity, reason } = req.body as z.infer<typeof stockSchema>;
  const data = await adminInventoryService.updateStock(req.params.productId, stockQuantity, reason, req);
  res.json({ success: true, message: 'Inventory updated successfully', data });
}));

// ==================== PRODUCTS (moderation) ====================

router.get('/products', asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req);
  const data = await adminInventoryService.listProducts({
    page,
    limit,
    search: queryText(req.query.search),
    status: queryOneOf(req.query.status, ['all', 'active', 'hidden', 'out-of-stock', 'low-stock'] as const) ?? 'all',
  });
  res.json({ success: true, data });
}));

router.put('/products/:productId/status', validate(productStatusSchema), asyncHandler(async (req, res) => {
  const product = await adminInventoryService.setProductActive(req.params.productId, req.body.isActive);
  if (!product) throw new ApiError(404, 'Product not found');

  logAction(req, 'UPDATE_PRODUCT_VISIBILITY', 'product', product.id, { name: product.name, isActive: product.isActive });
  res.json({
    success: true,
    message: product.isActive ? 'Product is visible in the store again' : 'Product hidden from the store',
    data: product,
  });
}));

// ==================== SIDEBAR BADGES ====================

// Cheap counts for the admin navigation, fetched on every admin page.
router.get('/badges', asyncHandler(async (_req, res) => {
  const [pendingApplications, disputes, reports, pendingPayouts, reportedReviews, paymentAlerts] = await Promise.all([
    prisma.sellerApplication.count({ where: { status: { in: ['PENDING', 'REVIEWING'] } } }),
    prisma.dispute.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
    prisma.flaggedProduct.count({ where: { status: 'PENDING' } }),
    prisma.payout.count({ where: { status: 'PENDING' } }),
    prisma.review.count({ where: { reports: { some: { resolvedAt: null } } } }),
    prisma.paymentAlert.count({ where: { resolvedAt: null } }),
  ]);
  // Reported products are handled on the disputes page, so they share its badge.
  res.json({ success: true, data: { pendingApplications, openDisputes: disputes + reports, pendingPayouts, reportedReviews, paymentAlerts } });
}));

// ==================== ACTIVITY LOGS ====================

router.get('/activity-logs', asyncHandler(async (req, res) => {
  const data = await getActivityLogs({
    entityType: queryText(req.query.entity),
    entityId: queryText(req.query.entityId),
    adminId: queryText(req.query.adminId),
    action: queryText(req.query.action),
    ...queryPage(req),
  });
  res.json({ success: true, data });
}));

export default router;

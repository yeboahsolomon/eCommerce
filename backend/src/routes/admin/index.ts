import { Router, Request, Response, NextFunction } from 'express';
import { requireSuperAdmin } from '../../middleware/admin-auth.middleware.js';
import { adminLoginLimiter, adminGeneralLimiter } from '../../middleware/adminRateLimit.js';
import { logAction } from '../../middleware/adminLogger.js';
import { resolveSellerDocPath } from '../../middleware/multer.middleware.js';

// ─────────────────────────────────────────────────────────────
// Sub-router imports
// ─────────────────────────────────────────────────────────────

import adminAuthRoutes, { adminAuthPublicRoutes } from '../admin-auth.routes.js';
import adminCoreRoutes from '../admin.routes.js';
import adminAuditRoutes from '../admin-audit.routes.js';
import couponRoutes from '../coupon.routes.js';
import transactionRoutes from './transactions.js';
import paymentAlertRoutes from './payment-alerts.js';
import settingsRoutes from './settings.js';
import disputeRoutes from './disputes.js';
import categoryRoutes from './categories.js';
import reviewRoutes from './reviews.js';
import announcementRoutes from './announcements.js';
import notificationRoutes from './notifications.js';

// ─────────────────────────────────────────────────────────────
// Centralised Admin Router
// ─────────────────────────────────────────────────────────────
//
// All admin routes live under /api/admin/* and are mounted
// through this single entry-point in src/index.ts.
//
// Route structure:
//   /api/admin/auth                → login (+ 2FA step), logout, me, change-password, 2fa/*, sessions
//   /api/admin/dashboard|analytics|badges → overview numbers
//   /api/admin/search              → the top bar's search box
//   /api/admin/notifications       → the bell: activity, work waiting, read marks
//   /api/admin/sellers             → seller management
//   /api/admin/seller-applications → seller applications
//   /api/admin/seller-docs         → applicants' identity documents (private files)
//   /api/admin/orders              → order fulfilment
//   /api/admin/products|inventory  → product moderation and stock
//   /api/admin/categories          → product categories
//   /api/admin/users               → user management
//   /api/admin/transactions        → payments
//   /api/admin/payment-alerts      → payment problems to deal with
//   /api/admin/disputes            → disputes and flagged products
//   /api/admin/reviews             → product reviews and store ratings
//   /api/admin/announcements       → announcements
//   /api/admin/audit-logs          → audit log viewer
//   /api/admin/settings            → admin profile, default commission, sample data
//   /api/admin/coupons             → coupon management
// Payout approval is in routes/payout.routes.ts (/api/payouts).
// ─────────────────────────────────────────────────────────────

const adminRouter = Router();

/**
 * Apply the general admin rate limiter to every admin route.
 * It caps the whole admin API per IP (see adminRateLimit.ts).
 */
adminRouter.use(adminGeneralLimiter);

// ─────────────────────────────────────────────────────────────
// AUTH — public (login, second factor) + protected (me, logout,
// change-password, 2FA status and recovery codes)
// ─────────────────────────────────────────────────────────────

// Login gets its own stricter rate limiter and does NOT require
// the admin auth middleware (the user isn't authenticated yet).
adminRouter.post('/auth/login', adminLoginLimiter, (req: Request, res: Response, next: NextFunction) => {
  // Forward to the public auth router's POST /login handler
  req.url = '/login';
  adminAuthPublicRoutes(req, res, next);
});

// The second sign-in step: authenticated by the short-lived challenge
// cookie that a correct password sets, not by an admin session.
for (const path of ['/auth/2fa/verify', '/auth/2fa/setup', '/auth/2fa/enable']) {
  adminRouter.post(path, (req: Request, res: Response, next: NextFunction) => {
    req.url = path.slice('/auth'.length);
    adminAuthPublicRoutes(req, res, next);
  });
}

// All other /auth/* routes require authentication
adminRouter.use('/auth', requireSuperAdmin, adminAuthRoutes);

// ─────────────────────────────────────────────────────────────
// PROTECTED ROUTES — all require admin auth
// ─────────────────────────────────────────────────────────────

adminRouter.use(requireSuperAdmin);

// Seller identity documents (Ghana Card, business registration).
// Private files: never cached, never sniffed, only for a signed-in super admin.
adminRouter.get('/seller-docs/:filename', (req: Request, res: Response) => {
  const filepath = resolveSellerDocPath(req.params.filename);
  if (!filepath) {
    res.status(404).json({ success: false, message: 'Document not found' });
    return;
  }
  logAction(req, 'VIEW_SELLER_DOCUMENT', 'seller_document', req.params.filename);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(filepath);
});

// Dashboard & Analytics
adminRouter.use('/', adminCoreRoutes);

// Audit Logs
adminRouter.use('/audit-logs', adminAuditRoutes);

// Coupons
adminRouter.use('/coupons', couponRoutes);

adminRouter.use('/categories', categoryRoutes);
adminRouter.use('/reviews', reviewRoutes);
adminRouter.use('/transactions', transactionRoutes);
adminRouter.use('/payment-alerts', paymentAlertRoutes);
adminRouter.use('/disputes', disputeRoutes);
adminRouter.use('/announcements', announcementRoutes);
adminRouter.use('/notifications', notificationRoutes);
adminRouter.use('/settings', settingsRoutes);

export default adminRouter;

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { doubleCsrf } from 'csrf-csrf';
import morgan from 'morgan';
import path from 'path';
import { config } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { generalLimiter, authLimiter } from './middleware/rate-limit.middleware.js';
import { sanitizeBody } from './middleware/sanitize.middleware.js';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './config/swagger.js';

// Route imports
import authRoutes from './routes/auth.routes.js';
import googleAuthRoutes from './routes/google-auth.routes.js';
import productRoutes from './routes/products.routes.js';
import categoryRoutes from './routes/categories.routes.js';
import cartRoutes from './routes/cart.routes.js';
import checkoutRoutes from './routes/checkout.routes.js';
import orderRoutes from './routes/orders.routes.js';
import paymentRoutes from './routes/payments.routes.js';
import uploadRoutes from './routes/upload.routes.js';
import wishlistRoutes from './routes/wishlist.routes.js';
import addressRoutes from './routes/addresses.routes.js';
import reviewRoutes from './routes/reviews.routes.js';
import adminRouter from './routes/admin/index.js';
import searchRoutes from './routes/search.routes.js';
import sellerRoutes from './routes/seller.routes.js';
import storeRoutes from './routes/stores.routes.js';
import siteRoutes from './routes/site.routes.js';
import sellerAnalyticsRoutes from './routes/seller-analytics.routes.js';
import sellerCouponRoutes from './routes/seller-coupons.routes.js';
import userRoutes from './routes/user.routes.js';
import webhookRoutes from './routes/webhook.routes.js';
import payoutRoutes from './routes/payout.routes.js';
import announcementRoutes from './routes/announcements.routes.js';
import notificationRoutes from './routes/notifications.routes.js';
import questionRoutes from './routes/questions.routes.js';
import stockAlertRoutes from './routes/stock-alerts.routes.js';
import { startCartRecoveryJob } from './jobs/cart-recovery.job.js';
import { startShopperAlertsJob } from './jobs/shopper-alerts.job.js';
import { startPaymentExpiryJob } from './jobs/payment-expiry.job.js';
import { startPaymentReconciliationJob } from './jobs/payment-reconciliation.job.js';

const app = express();

// Take the visitor's IP from X-Forwarded-For only as far as our own proxies go.
app.set('trust proxy', config.trustProxy);

// ==================== MIDDLEWARE ====================

// Request logging (development only)
if (config.nodeEnv === 'development') {
  app.use(morgan('dev'));
}

// Security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allow image loading
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  frameguard: { action: 'deny' },
}));

// Compression for responses
app.use(compression());
app.use(cookieParser());

// CORS configuration
app.use(cors({
  origin: config.corsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
}));

// Body parsing
app.use(
  express.json({
    limit: '10mb',
    // Webhook signatures are checked over the exact bytes received
    verify: (req, _res, buf) => {
      if (req.url?.includes('/webhook')) (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  }),
);
app.use(express.urlencoded({ extended: true }));

// Sanitize all string inputs (XSS prevention)
app.use(sanitizeBody);

// CSRF Protection (double-submit cookie pattern)
// We need to exclude webhooks from CSRF because external services (like Paystack)
// send POST requests without our CSRF token.
const { doubleCsrfProtection, generateCsrfToken } = doubleCsrf({
  getSecret: () => config.jwtSecret,
  getSessionIdentifier: (req) => req.ip || 'anonymous',
  cookieName: config.nodeEnv === 'production' ? '__Host-psifi.x-csrf-token' : 'psifi.x-csrf-token',
  cookieOptions: {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
    path: '/',
  },
  size: 64,
  ignoredMethods: ['GET', 'HEAD', 'OPTIONS'],
  getCsrfTokenFromRequest: (req) => req.headers['x-csrf-token'] as string,
});

app.use((req, res, next) => {
  // Server-to-server callbacks: no browser, no CSRF cookie. Each one is
  // authenticated by its own signature (Paystack).
  if (req.path.startsWith('/webhook') || req.path === '/api/payments/paystack/webhook') {
    return next();
  }
  doubleCsrfProtection(req, res, next);
});

// Endpoint for frontend to fetch the CSRF token
app.get('/api/csrf-token', (req: any, res) => {
  const csrfToken = generateCsrfToken(req, res);
  res.json({ csrfToken });
});

// Serve static files (uploaded images)
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

// General rate limiting (see rate-limit.middleware.ts)
app.use('/api', generalLimiter);

// ==================== ROUTES ====================

// Health check (no rate limit)
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    message: 'eCommerce API is running',
    version: '2.0.0',
    timestamp: new Date().toISOString(),
    features: [
      'authentication',
      'products',
      'cart',
      'orders',
      'payments (Paystack: mobile money and card)',
      'seller payouts',
      'wishlist',
      'reviews',
      'search',
      'admin dashboard',
    ],
  });
});

// Auth routes (stricter rate limit)
// One limiter for the whole /api/auth prefix (mounting it per router counted requests twice)
app.use('/api/auth', authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/auth', googleAuthRoutes);
app.use('/api/user', authLimiter, userRoutes);

// Core API routes
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/orders', orderRoutes);

// New feature routes
app.use('/api/payments', paymentRoutes);
app.use('/api/payouts', payoutRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/stock-alerts', stockAlertRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/webhook', webhookRoutes);

// ADMIN ROUTES — DO NOT MODIFY STOREFRONT ABOVE
app.use('/api/admin', adminRouter);

// Seller analytics routes (mounted BEFORE /api/seller to avoid /:slug catch-all)
app.use('/api/seller/analytics', sellerAnalyticsRoutes);
app.use('/api/seller/coupons', sellerCouponRoutes);

// Seller routes
app.use('/api/seller', sellerRoutes);
app.use('/api/stores', storeRoutes);
app.use('/api/site', siteRoutes);

// API Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: `${config.appName} API Documentation`,
}));

// ==================== ERROR HANDLING ====================

// 404 handler
app.use(notFoundHandler);

// Global error handler
app.use(errorHandler);

// ==================== SERVER ====================

app.listen(config.port, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   🛒 ${config.appName.padEnd(16)} eCommerce API Server v2.0      ║
║                                                           ║
║   📍 Local:    http://localhost:${config.port}                    ║
║   🔐 Mode:     ${config.nodeEnv.padEnd(15)}                      ║
║                                                           ║
║   📚 API Endpoints:                                       ║
║   • Auth:      /api/auth                                  ║
║   • Products:  /api/products                              ║
║   • Cart:      /api/cart                                  ║
║   • Orders:    /api/orders                                ║
║   • Payments:  /api/payments (Paystack)                     ║
║   • Payouts:   /api/payouts                                ║
║   • Wishlist:  /api/wishlist                              ║
║   • Reviews:   /api/reviews                               ║
║   • Search:    /api/search                                ║
║   • Analytics: /api/seller/analytics                      ║
║   • Admin:     /api/admin                                 ║
║   • Upload:    /api/upload                                ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);
});

// Start Background Jobs
startCartRecoveryJob();
startShopperAlertsJob();
startPaymentExpiryJob();
startPaymentReconciliationJob();

export default app;

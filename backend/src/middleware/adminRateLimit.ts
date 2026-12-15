import { rateLimit } from './rate-limiter-factory.js';

// ─────────────────────────────────────────────────────────────
// Admin-Specific Rate Limiters
// ─────────────────────────────────────────────────────────────
//
// Completely independent from the storefront limiters in
// `rate-limit.middleware.ts`. These only apply to /api/admin/*.
// Requests are counted per `req.ip` (the library's default), which can't be
// faked with an X-Forwarded-For header; see TRUST_PROXY.
// ─────────────────────────────────────────────────────────────

/**
 * Rate limiter for the admin login endpoint.
 *
 * **10 requests per 15 minutes per IP.**
 *
 * This is the strictest admin limiter to protect against
 * brute-force credential attacks on the admin portal.
 */
export const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: {
    success: false,
    message: 'Too many requests. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
});

/**
 * Rate limiter for the second sign-in step (authenticator or recovery code,
 * and enrolling an authenticator).
 *
 * **20 requests per 15 minutes per IP.** Wrong codes also count toward the
 * account's lockout (5 failures locks it for 15 minutes).
 */
export const adminTwoFactorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: {
    success: false,
    message: 'Too many requests. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * General rate limiter for all admin API endpoints.
 *
 * **1000 requests per 15 minutes per IP** (about one a second): the dashboard
 * loads several widgets per page and refreshes the badges every minute.
 *
 * Provides a safety net against automated abuse of authenticated
 * admin routes without impacting normal admin workflows.
 */
export const adminGeneralLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000,
  message: {
    success: false,
    message: 'Too many requests. Please wait a few minutes and try again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

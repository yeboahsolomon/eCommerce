import { rateLimit } from './rate-limiter-factory.js';

// ==================== RATE LIMITERS ====================

// General API rate limit - 100 requests per minute
export const generalLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  message: {
    success: false,
    message: 'Too many requests, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Authentication rate limit - 30 requests per 15 minutes (general auth operations)
/**
 * Paths under /api/auth that run on every page load or token rotation.
 * They are not credential guesses, so they must not count towards the
 * auth limit (otherwise normal browsing logs users out with 429s).
 */
const SESSION_PATHS = new Set(['/session', '/refresh', '/refresh-token', '/logout']);

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  message: {
    success: false,
    message: 'Too many requests, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Reads (GET /me, profile, addresses) and session upkeep are covered by the
  // general limiter; brute-forceable endpoints also have their own stricter limiters.
  skip: (req) => req.method === 'GET' || SESSION_PATHS.has(req.path),
});

// Login-specific rate limit - 5 attempts per 15 minutes (brute force protection)
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again in 15 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Don't count successful logins
});

// Search rate limit - 30 requests per minute
export const searchLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  message: {
    success: false,
    message: 'Too many search requests, please slow down.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Payment rate limit - 10 requests per minute (prevent spam)
export const paymentLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  message: {
    success: false,
    message: 'Too many payment requests. Please wait before trying again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Upload rate limit - 20 uploads per minute
export const uploadLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  message: {
    success: false,
    message: 'Too many uploads, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Password reset rate limit - 3 attempts per 15 minutes
export const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 3,
  message: {
    success: false,
    message: 'Too many password reset requests. Please try again in 15 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Email verification resend - 3 per 5 minutes
export const emailVerifyLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 3,
  message: {
    success: false,
    message: 'Too many verification requests. Please try again in a few minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Seller application rate limit - 3 per hour
export const applicationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3,
  message: {
    success: false,
    message: 'Too many application submissions. Please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Order problems and product reports - 10 per hour
export const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: {
    success: false,
    message: 'You have sent too many reports. Please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Personal data downloads - 5 per hour
export const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  message: {
    success: false,
    message: 'You have downloaded your data several times. Please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Public order tracking - stops people guessing order numbers
export const trackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 60,
  message: {
    success: false,
    message: 'Too many tracking requests. Please try again in a few minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Product questions - 20 per hour
export const questionLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  message: {
    success: false,
    message: 'You have asked a lot of questions. Please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

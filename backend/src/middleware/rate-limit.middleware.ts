import { createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { config } from '../config/env.js';
import { rateLimit } from './rate-limiter-factory.js';

// ==================== RATE LIMITERS ====================

/**
 * The web server builds product pages, store pages and the sitemap with
 * requests of its own, on behalf of every visitor but from one address. It
 * proves itself with a key made from the secret both servers already share
 * (the same steps are in frontend/lib/axios.ts).
 */
const webServerKey = config.adminJwtSecret // only tests can run without it (config/env.ts)
  ? createHmac('sha256', config.adminJwtSecret).update('web-server-requests').digest()
  : null;

export function isWebServer(req: Request): boolean {
  if (!webServerKey || req.method !== 'GET') return false;
  const key = Buffer.from(req.get('x-web-server-key') ?? '', 'hex');
  return key.length === webServerKey.length && timingSafeEqual(key, webServerKey);
}

// Per minute. A page makes about 10 to 15 requests, and people on the same
// mobile network or office often share one address.
const VISITOR_LIMIT = 300;
const WEB_SERVER_LIMIT = 6000;

// General API rate limit
export const generalLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: (req) => (isWebServer(req) ? WEB_SERVER_LIMIT : VISITOR_LIMIT),
  keyGenerator: (req) => (isWebServer(req) ? 'web-server' : ipKeyGenerator(req.ip ?? '')),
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
// Per address per minute. Many shoppers on one mobile network can share an
// address, and the suggestions while typing count too, so these are generous.
export const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { success: false, message: 'Too many searches. Please wait a moment.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const suggestionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  message: { success: false, message: 'Too many searches. Please wait a moment.' },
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

// Phone codes, asked for or tried - 20 per 15 minutes for each account (after `authenticate`)
export const phoneCodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  keyGenerator: (req) => req.user!.id,
  message: {
    success: false,
    message: 'Too many tries. Please wait a few minutes.',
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

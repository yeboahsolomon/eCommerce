import { Router, Request, Response, NextFunction } from 'express';
import prisma from '../config/database.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireStepUpAuth } from '../middleware/auth.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { ApiResponseHandler } from '../utils/response.js';
import { z } from 'zod';
import { exportLimiter, loginLimiter, phoneCodeLimiter } from '../middleware/rate-limit.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { accountService } from '../services/account.service.js';
import { authService } from '../services/auth.service.js';
import { phoneVerificationService } from '../services/phone-verification.service.js';
import { clearAuthCookies } from '../utils/auth-cookies.js';
import { confirmedGoogleEmail } from './google-auth.routes.js';

const router = Router();

// ============================================================
// GET /api/user/profile
// Get current authenticated user's profile
// ============================================================

router.get(
  '/profile',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.user!.id },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          role: true,
          status: true,
          emailVerified: true,
          phoneVerified: true,
          avatarUrl: true,
          createdAt: true,
          lastLoginAt: true,
          addresses: {
            orderBy: [
              { isDefault: 'desc' },
              { createdAt: 'desc' },
            ],
          },
        },
      });

      if (!user) {
        throw new ApiError(404, 'User not found.');
      }

      return ApiResponseHandler.success(res, { user });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// PUT /api/user/profile
// Update current authenticated user's profile
// ============================================================

router.put(
  '/profile',
  authenticate,
  requireStepUpAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { firstName, lastName, phone } = req.body;
      const user = await authService.updateMe(req.user!.id, { firstName, lastName, phone });

      return ApiResponseHandler.success(res, { user }, 'Profile updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// POST /api/user/phone/send-code   body: { phone }
// POST /api/user/phone/verify      body: { phone, code }
// Confirm a phone number with a code sent over WhatsApp
// ============================================================

const phoneSchema = z.string().trim().max(20);

router.post('/phone/send-code', authenticate, phoneCodeLimiter, validate(z.object({ phone: phoneSchema })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    return ApiResponseHandler.success(res, await phoneVerificationService.sendCode(req.user!.id, req.body.phone));
  } catch (error) {
    next(error);
  }
});

const verifyPhoneSchema = z.object({ phone: phoneSchema, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });

router.post('/phone/verify', authenticate, phoneCodeLimiter, validate(verifyPhoneSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await phoneVerificationService.verifyCode(req.user!.id, req.body.phone, req.body.code);
    return ApiResponseHandler.success(res, data, 'Phone number verified.');
  } catch (error) {
    next(error);
  }
});

// ============================================================
// GET /api/user/export
// A copy of everything we hold about the signed-in person
// ============================================================

router.get('/export', authenticate, exportLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    return ApiResponseHandler.success(res, await accountService.exportData(req.user!.id));
  } catch (error) {
    next(error);
  }
});

// ============================================================
// GET /api/user/deletion-status
// How to confirm a deletion, and what has to be settled first
// ============================================================

router.get('/deletion-status', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    return ApiResponseHandler.success(res, await accountService.deletionStatus(req.user!.id));
  } catch (error) {
    next(error);
  }
});

// ============================================================
// POST /api/user/delete   body: { password } or { googleCredential }
// Delete the signed-in person's own account
// ============================================================

const deleteAccountSchema = z.object({
  password: z.string().max(200).optional(),
  googleCredential: z.string().max(5000).optional(),
});

router.post('/delete', loginLimiter, authenticate, validate(deleteAccountSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { password, googleCredential } = req.body as z.infer<typeof deleteAccountSchema>;
    const googleEmail = googleCredential ? await confirmedGoogleEmail(googleCredential) : undefined;
    await accountService.deleteAccount(req.user!.id, { password, googleEmail });
    clearAuthCookies(res);
    return ApiResponseHandler.success(res, null, 'Your account was deleted.');
  } catch (error) {
    next(error);
  }
});

export default router;

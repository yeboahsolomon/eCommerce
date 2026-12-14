import { Router, Request, Response, NextFunction } from 'express';
import { adminAuthService } from '../services/admin-auth.service.js';
import { admin2faService } from '../services/admin-2fa.service.js';
import {
  ADMIN_CHALLENGE_COOKIE,
  ADMIN_CHALLENGE_TTL_MS,
  signAdminChallengeToken,
  signAdminToken,
  verifyAdminChallengeToken,
} from '../utils/adminJwt.js';
import { ApiResponseHandler } from '../utils/response.js';
import { adminTwoFactorLimiter } from '../middleware/adminRateLimit.js';
import { config } from '../config/env.js';
import prisma from '../config/database.js';

// ─────────────────────────────────────────────────────────────
// Admin sign-in is two steps, and both are required:
//
//   1. POST /login with email + password. Success sets a short-lived
//      `admin_2fa` challenge cookie, never the session.
//   2. With that cookie, either
//        POST /2fa/verify  (authenticator code or a recovery code), or,
//        for an admin who has no authenticator yet,
//        POST /2fa/setup then POST /2fa/enable.
//      Success sets the 8-hour `admin_token` session cookie.
//
// `publicRouter` holds the routes used before sign-in completes; the
// default export holds those that need a signed-in admin. Both are
// mounted by routes/admin/index.ts.
// ─────────────────────────────────────────────────────────────

const publicRouter = Router();
const router = Router();

const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 hours, matches the JWT

function clientIp(req: Request): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

function challengeCookieOptions() {
  return {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: 'lax' as const,
    path: '/',
  };
}

async function logSecurityEvent(req: Request, email: string, status: 'SUCCESS' | 'FAILED' | 'BLOCKED', note: string) {
  try {
    await prisma.securityLog.create({
      data: {
        email: email.toLowerCase(),
        ipAddress: clientIp(req),
        status,
        userAgent: `[admin] ${note}: ${req.headers['user-agent'] ?? 'unknown'}`.slice(0, 500),
      },
    });
  } catch (error) {
    // A failed log write must not decide whether someone can sign in.
    console.error('Admin security log write failed:', error);
  }
}

/** Count a wrong second-factor code toward the account lockout. Returns true when now locked. */
async function recordFailedSecondFactor(adminId: string): Promise<boolean> {
  const updated = await prisma.superAdmin.update({
    where: { id: adminId },
    data: { failedLoginAttempts: { increment: 1 } },
    select: { failedLoginAttempts: true },
  });
  if (updated.failedLoginAttempts >= 5) {
    await prisma.superAdmin.update({
      where: { id: adminId },
      data: { lockedUntil: new Date(Date.now() + 15 * 60 * 1000) },
    });
    return true;
  }
  return false;
}

/**
 * Load the admin named by the challenge cookie, refusing an expired
 * challenge or an account that is inactive or locked. Sends the error
 * response itself and returns null when the request can't go on.
 */
async function adminFromChallenge(req: Request, res: Response) {
  const token = req.cookies?.[ADMIN_CHALLENGE_COOKIE];
  const challenge = token ? verifyAdminChallengeToken(token) : null;
  if (!challenge) {
    ApiResponseHandler.error(res, 'Your sign-in has expired. Please enter your email and password again.', 401);
    return null;
  }

  const admin = await prisma.superAdmin.findUnique({ where: { id: challenge.adminId } });
  if (!admin || !admin.isActive) {
    res.clearCookie(ADMIN_CHALLENGE_COOKIE, challengeCookieOptions());
    ApiResponseHandler.error(res, 'Your sign-in has expired. Please enter your email and password again.', 401);
    return null;
  }
  if (admin.lockedUntil && admin.lockedUntil > new Date()) {
    res.clearCookie(ADMIN_CHALLENGE_COOKIE, challengeCookieOptions());
    ApiResponseHandler.error(res, 'Account locked due to too many failed attempts. Try again later.', 403);
    return null;
  }
  return admin;
}

/** Both factors passed: end the challenge and start the 8-hour session. */
async function completeSignIn(req: Request, res: Response, admin: { id: string; name: string; email: string }) {
  await adminAuthService.handleSuccessfulLogin(admin.id, clientIp(req));

  res.clearCookie(ADMIN_CHALLENGE_COOKIE, challengeCookieOptions());
  res.cookie('admin_token', signAdminToken({ adminId: admin.id, email: admin.email, role: 'superadmin' }), {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE_MS,
  });

  return { name: admin.name, email: admin.email, role: 'superadmin' as const };
}

// ============================================================
// POST /api/admin/auth/login  (step 1: password)
// ============================================================

publicRouter.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return ApiResponseHandler.error(res, 'Email and password are required', 400);
    }

    const admin = await adminAuthService.getAdminByEmail(email);

    if (!admin) {
      return ApiResponseHandler.error(res, 'Invalid credentials', 401);
    }

    if (!admin.isActive) {
      return ApiResponseHandler.error(res, 'Admin account has been deactivated', 403);
    }

    // Check if account is locked
    if (admin.lockedUntil && admin.lockedUntil > new Date()) {
      return ApiResponseHandler.error(res, 'Account locked due to too many failed attempts. Try again later.', 403);
    }

    const isMatch = await adminAuthService.comparePassword(password, admin.passwordHash);

    if (!isMatch) {
      await logSecurityEvent(req, admin.email, 'FAILED', 'wrong password');
      await adminAuthService.handleFailedLogin(admin.id, admin.failedLoginAttempts);
      // The service throws an ApiError which will be caught by the error handler
      return;
    }

    // The password is right, but that alone never opens a session. The
    // failed-attempt counter is only reset once the second factor passes too,
    // so wrong codes and wrong passwords share one lockout.
    res.clearCookie('admin_token', { path: '/' });
    res.cookie(ADMIN_CHALLENGE_COOKIE, signAdminChallengeToken(admin.id), {
      ...challengeCookieOptions(),
      maxAge: ADMIN_CHALLENGE_TTL_MS,
    });

    return res.json({
      success: true,
      twoFactorRequired: true,
      setupRequired: !admin.twoFactorEnabled,
    });
  } catch (error) {
    next(error);
  }
});

// ============================================================
// POST /api/admin/auth/2fa/verify  (step 2: code or recovery code)
// ============================================================

publicRouter.post('/2fa/verify', adminTwoFactorLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const admin = await adminFromChallenge(req, res);
    if (!admin) return;

    if (!admin.twoFactorEnabled) {
      return ApiResponseHandler.error(res, 'Set up your authenticator app first.', 409);
    }

    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const recoveryCode = typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode : '';
    if (!code && !recoveryCode) {
      return ApiResponseHandler.error(res, 'Enter the 6-digit code from your authenticator app.', 400);
    }

    const check = recoveryCode
      ? await admin2faService.verifyRecoveryCode(admin.id, recoveryCode)
      : await admin2faService.verifyCode(admin.id, code);

    if (!check.ok) {
      const locked = await recordFailedSecondFactor(admin.id);
      await logSecurityEvent(req, admin.email, locked ? 'BLOCKED' : 'FAILED', recoveryCode ? 'wrong recovery code' : 'wrong 2FA code');
      if (locked) {
        res.clearCookie(ADMIN_CHALLENGE_COOKIE, challengeCookieOptions());
        return ApiResponseHandler.error(res, 'Account locked due to too many failed attempts. Try again in 15 minutes.', 403);
      }
      return ApiResponseHandler.error(
        res,
        recoveryCode ? 'That recovery code is not valid or was already used.' : 'That code is not valid. Check your authenticator app and try again.',
        401
      );
    }

    await logSecurityEvent(req, admin.email, 'SUCCESS', check.method === 'recovery' ? 'signed in with recovery code' : 'signed in with 2FA');
    const adminInfo = await completeSignIn(req, res, admin);

    return res.json({
      success: true,
      admin: adminInfo,
      data: { method: check.method, recoveryCodesRemaining: check.recoveryCodesRemaining },
    });
  } catch (error) {
    next(error);
  }
});

// ============================================================
// POST /api/admin/auth/2fa/setup  (first sign-in: new secret + QR code)
// ============================================================

publicRouter.post('/2fa/setup', adminTwoFactorLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const admin = await adminFromChallenge(req, res);
    if (!admin) return;

    // An admin who already has an authenticator can't replace it from the
    // sign-in screen: that would let a stolen password take over the account.
    if (admin.twoFactorEnabled) {
      return ApiResponseHandler.error(res, 'Two-factor authentication is already set up for this account.', 409);
    }

    const setup = await admin2faService.beginSetup(admin);
    return ApiResponseHandler.success(res, setup);
  } catch (error) {
    next(error);
  }
});

// ============================================================
// POST /api/admin/auth/2fa/enable  (first sign-in: confirm the first code)
// ============================================================

publicRouter.post('/2fa/enable', adminTwoFactorLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const admin = await adminFromChallenge(req, res);
    if (!admin) return;

    if (admin.twoFactorEnabled) {
      return ApiResponseHandler.error(res, 'Two-factor authentication is already set up for this account.', 409);
    }

    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const recoveryCodes = code ? await admin2faService.confirmSetup(admin.id, code) : null;

    if (!recoveryCodes) {
      const locked = await recordFailedSecondFactor(admin.id);
      await logSecurityEvent(req, admin.email, locked ? 'BLOCKED' : 'FAILED', 'wrong code during 2FA setup');
      if (locked) {
        res.clearCookie(ADMIN_CHALLENGE_COOKIE, challengeCookieOptions());
        return ApiResponseHandler.error(res, 'Account locked due to too many failed attempts. Try again in 15 minutes.', 403);
      }
      return ApiResponseHandler.error(res, 'That code is not valid. Scan the QR code again and enter the newest code.', 401);
    }

    await logSecurityEvent(req, admin.email, 'SUCCESS', '2FA enabled');
    const adminInfo = await completeSignIn(req, res, admin);

    return res.json({ success: true, admin: adminInfo, data: { recoveryCodes } });
  } catch (error) {
    next(error);
  }
});

// ============================================================
// POST /api/admin/auth/logout
// ============================================================

/**
 * Clear the admin session by removing the `admin_token` cookie.
 */
router.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.clearCookie('admin_token', { path: '/' });
    res.clearCookie(ADMIN_CHALLENGE_COOKIE, challengeCookieOptions());
    return res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// ============================================================
// GET /api/admin/auth/me
// ============================================================

/**
 * Return the currently authenticated admin's profile.
 * Requires `requireSuperAdmin` (applied by centralized router).
 */
router.get('/me', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adminId = req.admin!.adminId ?? req.admin!.id;
    const admin = await adminAuthService.getAdminById(adminId);

    if (!admin) {
      return ApiResponseHandler.error(res, 'Admin not found', 404);
    }

    return res.json({ success: true, admin });
  } catch (error) {
    next(error);
  }
});

// ============================================================
// GET /api/admin/auth/2fa/status
// ============================================================

router.get('/2fa/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await admin2faService.getStatus(req.admin!.id);
    return ApiResponseHandler.success(res, status);
  } catch (error) {
    next(error);
  }
});

// ============================================================
// POST /api/admin/auth/2fa/recovery-codes  (replace all recovery codes)
// ============================================================

/**
 * Needs the password and a current authenticator code, so a session left
 * open on someone else's screen can't be used to mint new codes.
 */
router.post('/2fa/recovery-codes', adminTwoFactorLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { password, code } = req.body ?? {};
    if (typeof password !== 'string' || typeof code !== 'string' || !password || !code) {
      return ApiResponseHandler.error(res, 'Your password and a code from your authenticator app are required.', 400);
    }

    const admin = await prisma.superAdmin.findUnique({ where: { id: req.admin!.id } });
    if (!admin) {
      return ApiResponseHandler.error(res, 'Admin not found', 404);
    }
    if (!admin.twoFactorEnabled) {
      return ApiResponseHandler.error(res, 'Two-factor authentication is not set up for this account.', 409);
    }

    const passwordOk = await adminAuthService.comparePassword(password, admin.passwordHash);
    const codeCheck = passwordOk ? await admin2faService.verifyCode(admin.id, code) : { ok: false as const };
    if (!passwordOk || !codeCheck.ok) {
      await logSecurityEvent(req, admin.email, 'FAILED', 'recovery code reset refused');
      return ApiResponseHandler.error(res, 'Incorrect password or authenticator code.', 401);
    }

    const recoveryCodes = await admin2faService.regenerateRecoveryCodes(admin.id);
    await logSecurityEvent(req, admin.email, 'SUCCESS', 'recovery codes replaced');
    return ApiResponseHandler.success(res, { recoveryCodes }, 'New recovery codes created. The old ones no longer work.');
  } catch (error) {
    next(error);
  }
});

// ============================================================
// POST /api/admin/auth/change-password
// ============================================================

/**
 * Change the current admin's password.
 * Requires `requireSuperAdmin` (applied by centralized router).
 */
router.post('/change-password', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return ApiResponseHandler.error(res, 'Current and new passwords are required', 400);
    }

    const adminId = req.admin!.adminId ?? req.admin!.id;
    // We need the full record to get the hash
    const admin = await prisma.superAdmin.findUnique({ where: { id: adminId } });

    if (!admin) {
      return ApiResponseHandler.error(res, 'Admin not found', 404);
    }

    const isMatch = await adminAuthService.comparePassword(currentPassword, admin.passwordHash);

    if (!isMatch) {
      return ApiResponseHandler.error(res, 'Incorrect current password', 401);
    }

    const newHash = await adminAuthService.hashPassword(newPassword);

    await prisma.superAdmin.update({
      where: { id: adminId },
      data: { passwordHash: newHash }
    });

    return res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

export { publicRouter as adminAuthPublicRoutes };
export default router;

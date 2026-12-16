import { Router, Request, Response, NextFunction } from 'express';
import { adminAuthService, adminPasswordSchema } from '../services/admin-auth.service.js';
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
import { z } from 'zod';
import { validate } from '../middleware/validate.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { ADMIN_SESSION_TTL_MS, adminSessionService } from '../services/admin-session.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { clientIp } from '../utils/client-ip.js';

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

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(200),
    newPassword: adminPasswordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'The new password must be different from the current one',
  });

// One answer for every way the password step can fail, so it can't be used
// to find out which emails are admins or whether an account is locked.
const LOGIN_REFUSED =
  'Incorrect email or password. After 5 failed attempts an account is locked for 15 minutes.';

function adminCookieOptions() {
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
        email: email.toLowerCase().slice(0, 254),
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
    res.clearCookie(ADMIN_CHALLENGE_COOKIE, adminCookieOptions());
    ApiResponseHandler.error(res, 'Your sign-in has expired. Please enter your email and password again.', 401);
    return null;
  }
  if (admin.lockedUntil && admin.lockedUntil > new Date()) {
    res.clearCookie(ADMIN_CHALLENGE_COOKIE, adminCookieOptions());
    ApiResponseHandler.error(res, 'Account locked due to too many failed attempts. Try again later.', 403);
    return null;
  }
  return admin;
}

/** Both factors passed: end the challenge and start the 8-hour session. */
async function completeSignIn(req: Request, res: Response, admin: { id: string; name: string; email: string }) {
  await adminAuthService.handleSuccessfulLogin(admin.id, clientIp(req));

  res.clearCookie(ADMIN_CHALLENGE_COOKIE, adminCookieOptions());
  const sessionId = await adminSessionService.create(admin, req);
  res.cookie('admin_token', signAdminToken({ adminId: admin.id, email: admin.email, role: 'superadmin', sessionId }), {
    ...adminCookieOptions(),
    maxAge: ADMIN_SESSION_TTL_MS,
  });

  return { name: admin.name, email: admin.email, role: 'superadmin' as const };
}

// ============================================================
// POST /api/admin/auth/login  (step 1: password)
// ============================================================

publicRouter.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      return ApiResponseHandler.error(res, 'Email and password are required', 400);
    }

    const admin = await adminAuthService.getAdminByEmail(email);
    // Compared even when there is no such admin, so both take the same time.
    const isMatch = await adminAuthService.comparePassword(password, admin?.passwordHash);

    if (!admin) {
      await logSecurityEvent(req, email, 'FAILED', 'unknown email');
      return ApiResponseHandler.error(res, LOGIN_REFUSED, 401);
    }
    if (!admin.isActive || (admin.lockedUntil && admin.lockedUntil > new Date())) {
      await logSecurityEvent(req, admin.email, 'BLOCKED', admin.isActive ? 'account locked' : 'account deactivated');
      return ApiResponseHandler.error(res, LOGIN_REFUSED, 401);
    }
    if (!isMatch) {
      const locked = await adminAuthService.recordFailedAttempt(admin.id);
      await logSecurityEvent(req, admin.email, locked ? 'BLOCKED' : 'FAILED', 'wrong password');
      return ApiResponseHandler.error(res, LOGIN_REFUSED, 401);
    }

    // The password is right, but that alone never opens a session. The
    // failed-attempt counter is only reset once the second factor passes too,
    // so wrong codes and wrong passwords share one lockout.
    res.clearCookie('admin_token', adminCookieOptions());
    res.cookie(ADMIN_CHALLENGE_COOKIE, signAdminChallengeToken(admin.id), {
      ...adminCookieOptions(),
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
      const locked = await adminAuthService.recordFailedAttempt(admin.id);
      await logSecurityEvent(req, admin.email, locked ? 'BLOCKED' : 'FAILED', recoveryCode ? 'wrong recovery code' : 'wrong 2FA code');
      if (locked) {
        res.clearCookie(ADMIN_CHALLENGE_COOKIE, adminCookieOptions());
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
      const locked = await adminAuthService.recordFailedAttempt(admin.id);
      await logSecurityEvent(req, admin.email, locked ? 'BLOCKED' : 'FAILED', 'wrong code during 2FA setup');
      if (locked) {
        res.clearCookie(ADMIN_CHALLENGE_COOKIE, adminCookieOptions());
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
 * End this session on the server as well as in the browser, so a copy of
 * the cookie is no use afterwards.
 */
router.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await adminSessionService.end(req.admin!.id, req.admin!.sessionId);
    res.clearCookie('admin_token', adminCookieOptions());
    res.clearCookie(ADMIN_CHALLENGE_COOKIE, adminCookieOptions());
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
router.get('/me', (req: Request, res: Response) => {
  const { adminId: _adminId, sessionId: _sessionId, ...admin } = req.admin!;
  res.json({ success: true, admin });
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
// Moving to a new authenticator (a new phone) while signed in
//
//   1. POST /2fa/change          password + a code from the current
//                                authenticator, or a recovery code → QR code
//   2. POST /2fa/change/confirm  first code from the new one → recovery codes
//
// The old authenticator keeps working until step 2 succeeds.
// ============================================================

const startChangeSchema = z
  .object({
    password: z.string().min(1).max(200),
    code: z.string().max(20).optional(),
    recoveryCode: z.string().max(40).optional(),
  })
  .refine((v) => v.code || v.recoveryCode, { message: 'Enter a code from your authenticator app or a recovery code.' });

router.post('/2fa/change', adminTwoFactorLimiter, validate(startChangeSchema), asyncHandler(async (req, res) => {
  const { password, code, recoveryCode } = req.body as z.infer<typeof startChangeSchema>;
  const { id, email } = req.admin!;

  // Password first: a recovery code must not be used up by a wrong password.
  const ok =
    (await adminAuthService.checkPassword(id, password)) &&
    (recoveryCode ? await admin2faService.verifyRecoveryCode(id, recoveryCode) : await admin2faService.verifyCode(id, code!)).ok;
  if (!ok) {
    await logSecurityEvent(req, email, 'FAILED', 'authenticator change refused');
    throw new ApiError(400, recoveryCode ? 'Incorrect password or recovery code.' : 'Incorrect password or authenticator code.');
  }

  ApiResponseHandler.success(res, await admin2faService.beginSetup({ id, email }));
}));

router.post('/2fa/change/confirm', adminTwoFactorLimiter, asyncHandler(async (req, res) => {
  const { id, email, sessionId } = req.admin!;
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const recoveryCodes = code ? await admin2faService.confirmSetup(id, code) : null;
  if (!recoveryCodes) {
    await logSecurityEvent(req, email, 'FAILED', 'wrong code while changing authenticator');
    throw new ApiError(400, 'That code is not valid. Enter the newest code from the new phone.');
  }

  // Like a password change: whoever used the old one is out.
  await adminSessionService.endOthers(id, sessionId);
  await logSecurityEvent(req, email, 'SUCCESS', 'authenticator changed');
  ApiResponseHandler.success(res, { recoveryCodes }, 'Your new phone is set up. The old one no longer works.');
}));

// ============================================================
// Sessions: see where this account is signed in, and end sessions
// ============================================================

router.get('/sessions', asyncHandler(async (req, res) => {
  const sessions = await adminSessionService.listActive(req.admin!.id, req.admin!.sessionId);
  ApiResponseHandler.success(res, sessions);
}));

/** End every other session ("sign out everywhere else"). */
router.delete('/sessions', asyncHandler(async (req, res) => {
  const ended = await adminSessionService.endOthers(req.admin!.id, req.admin!.sessionId);
  await logSecurityEvent(req, req.admin!.email, 'SUCCESS', `signed out ${ended} other session(s)`);
  ApiResponseHandler.success(res, { ended }, 'Signed out everywhere else.');
}));

router.delete('/sessions/:id', asyncHandler(async (req, res) => {
  if (req.params.id === req.admin!.sessionId) {
    throw new ApiError(400, 'This is the session you are using. Use Log out instead.');
  }
  const ended = await adminSessionService.end(req.admin!.id, req.params.id);
  if (!ended) throw new ApiError(404, 'That session has already ended.');
  await logSecurityEvent(req, req.admin!.email, 'SUCCESS', 'ended another session');
  ApiResponseHandler.success(res, null, 'Session ended.');
}));

// ============================================================
// POST /api/admin/auth/change-password
// ============================================================

/**
 * Change the signed-in admin's password, and sign out every other session:
 * if the old password had leaked, whoever used it is out at once.
 */
router.post('/change-password', adminTwoFactorLimiter, validate(changePasswordSchema), asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
  const { id: adminId, email, sessionId } = req.admin!;

  if (!(await adminAuthService.checkPassword(adminId, currentPassword))) {
    await logSecurityEvent(req, email, 'FAILED', 'password change refused');
    throw new ApiError(400, 'Your current password is incorrect.');
  }

  await prisma.superAdmin.update({
    where: { id: adminId },
    data: { passwordHash: await adminAuthService.hashPassword(newPassword) },
  });
  await adminSessionService.endOthers(adminId, sessionId);
  await logSecurityEvent(req, email, 'SUCCESS', 'password changed');
  ApiResponseHandler.success(res, null, 'Password changed. Your other sessions were signed out.');
}));

export { publicRouter as adminAuthPublicRoutes };
export default router;

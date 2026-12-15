import { Request, Response, NextFunction } from 'express';
import { config } from '../config/env.js';
import { verifyAdminToken } from '../utils/adminJwt.js';
import { adminAuthService } from '../services/admin-auth.service.js';
import { adminSessionService } from '../services/admin-session.service.js';

// ─────────────────────────────────────────────────────────────
// Type Augmentation — attach the full SuperAdmin document to req
// ─────────────────────────────────────────────────────────────

/** Shape of the SuperAdmin record attached to `req.admin` (password excluded). */
export interface AdminRequestUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  lastLoginIP: string | null;
  createdAt: Date;
  /** Convenience alias so callers can use either `req.admin.id` or `req.admin.adminId`. */
  adminId: string;
  /** The session this request was made with. */
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AdminRequestUser;
    }
  }
}

// ─────────────────────────────────────────────────────────────
// Standardised 401 response
// ─────────────────────────────────────────────────────────────

const UNAUTHORIZED_RESPONSE = {
  success: false,
  error: 'Unauthorized',
  code: 'ADMIN_AUTH_FAILED',
} as const;

/**
 * Refuse, and clear the cookie. A token whose session has ended still looks
 * valid to the frontend's proxy.ts, which would keep sending the browser from
 * the login page back to the dashboard.
 */
function refuse(res: Response): void {
  res.clearCookie('admin_token', {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/',
  });
  res.status(401).json(UNAUTHORIZED_RESPONSE);
}

/**
 * Express middleware that protects admin-only routes.
 *
 * **Auth flow:**
 * 1. Extract `admin_token` from `req.cookies`
 * 2. Verify the JWT via `verifyAdminToken()`
 * 3. Look up the SuperAdmin record by `adminId`
 * 4. Confirm the account is active and the session hasn't been ended
 * 5. Attach the full admin document to `req.admin`
 *
 * If **any** check fails the middleware returns a `401` JSON
 * response and **never** calls `next()`.
 *
 * @example
 * ```ts
 * router.use(requireSuperAdmin);
 * ```
 */
export const requireSuperAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const token = req.cookies?.admin_token;
    const decoded = typeof token === 'string' ? verifyAdminToken(token) : null;
    if (!decoded) {
      refuse(res);
      return;
    }

    const [admin, sessionActive] = await Promise.all([
      adminAuthService.getAdminById(decoded.adminId),
      adminSessionService.isActive(decoded.sessionId, decoded.adminId),
    ]);
    if (!admin?.isActive || !sessionActive) {
      refuse(res);
      return;
    }

    req.admin = { ...admin, adminId: admin.id, sessionId: decoded.sessionId };
    next();
  } catch (error) {
    // Express 4 doesn't catch errors from async middleware by itself.
    next(error);
  }
};

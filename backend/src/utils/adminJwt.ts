import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

export interface AdminTokenPayload {
  adminId: string;
  email: string;
  role: 'superadmin';
}

/** What a full admin session token carries: password and second factor both passed. */
interface AdminSessionClaims extends AdminTokenPayload {
  mfa: true;
}

/** Short-lived proof that the password was right, waiting for the second factor. */
export interface AdminChallengePayload {
  adminId: string;
  purpose: 'admin-2fa';
}

export const ADMIN_CHALLENGE_COOKIE = 'admin_2fa';
export const ADMIN_CHALLENGE_TTL_MS = 10 * 60 * 1000;

const getSecret = (): string => {
  const secret = process.env.ADMIN_JWT_SECRET;
  if (!secret) {
    if (config.nodeEnv === 'production') {
      throw new Error('ADMIN_JWT_SECRET environment variable is not defined');
    }
    return 'fallback_dev_admin_secret'; // Fallback for dev ONLY
  }
  return secret;
};

/**
 * Sign a full admin session token. Only call this once both the password and
 * the second factor have been checked.
 */
export const signAdminToken = (payload: AdminTokenPayload): string => {
  const claims: AdminSessionClaims = {
    adminId: payload.adminId,
    email: payload.email,
    role: 'superadmin',
    mfa: true,
  };
  return jwt.sign(claims, getSecret(), {
    expiresIn: '8h', // Expiry: 8 hours as requested
  });
};

/**
 * Verify a full admin session token. Tokens from before two-factor sign-in
 * (no `mfa` claim) and challenge tokens are refused.
 */
export const verifyAdminToken = (token: string): AdminTokenPayload | null => {
  try {
    const decoded = jwt.verify(token, getSecret()) as Partial<AdminSessionClaims>;
    if (decoded.mfa !== true || decoded.role !== 'superadmin' || !decoded.adminId || !decoded.email) {
      return null;
    }
    return { adminId: decoded.adminId, email: decoded.email, role: 'superadmin' };
  } catch {
    return null;
  }
};

export const signAdminChallengeToken = (adminId: string): string => {
  const payload: AdminChallengePayload = { adminId, purpose: 'admin-2fa' };
  return jwt.sign(payload, getSecret(), { expiresIn: Math.floor(ADMIN_CHALLENGE_TTL_MS / 1000) });
};

export const verifyAdminChallengeToken = (token: string): AdminChallengePayload | null => {
  try {
    const decoded = jwt.verify(token, getSecret()) as Partial<AdminChallengePayload>;
    if (decoded.purpose !== 'admin-2fa' || !decoded.adminId) return null;
    return { adminId: decoded.adminId, purpose: 'admin-2fa' };
  } catch {
    return null;
  }
};

export const refreshAdminToken = (token: string): string | null => {
  const decoded = verifyAdminToken(token);
  if (!decoded) return null;

  // Re-sign with the same payload to reset the 8h expiration
  return signAdminToken({
    adminId: decoded.adminId,
    email: decoded.email,
    role: decoded.role,
  });
};

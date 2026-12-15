import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

export interface AdminTokenPayload {
  adminId: string;
  email: string;
  role: 'superadmin';
  /** The AdminSession row this token belongs to; it must still be active. */
  sessionId: string;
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

const ALGORITHM = 'HS256' as const;

const getSecret = (): string => {
  const secret = config.adminJwtSecret;
  if (secret) return secret;
  if (config.nodeEnv === 'test') return 'test_admin_secret';
  throw new Error('ADMIN_JWT_SECRET environment variable is not defined');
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
    sessionId: payload.sessionId,
    mfa: true,
  };
  return jwt.sign(claims, getSecret(), {
    algorithm: ALGORITHM,
    expiresIn: '8h',
  });
};

/**
 * Verify a full admin session token. Tokens from before two-factor sign-in
 * (no `mfa` claim), without a session id, and challenge tokens are refused.
 */
export const verifyAdminToken = (token: string): AdminTokenPayload | null => {
  try {
    const decoded = jwt.verify(token, getSecret(), { algorithms: [ALGORITHM] }) as Partial<AdminSessionClaims>;
    if (decoded.mfa !== true || decoded.role !== 'superadmin' || !decoded.adminId || !decoded.email || !decoded.sessionId) {
      return null;
    }
    return { adminId: decoded.adminId, email: decoded.email, role: 'superadmin', sessionId: decoded.sessionId };
  } catch {
    return null;
  }
};

export const signAdminChallengeToken = (adminId: string): string => {
  const payload: AdminChallengePayload = { adminId, purpose: 'admin-2fa' };
  return jwt.sign(payload, getSecret(), {
    algorithm: ALGORITHM,
    expiresIn: Math.floor(ADMIN_CHALLENGE_TTL_MS / 1000),
  });
};

export const verifyAdminChallengeToken = (token: string): AdminChallengePayload | null => {
  try {
    const decoded = jwt.verify(token, getSecret(), { algorithms: [ALGORITHM] }) as Partial<AdminChallengePayload>;
    if (decoded.purpose !== 'admin-2fa' || !decoded.adminId) return null;
    return { adminId: decoded.adminId, purpose: 'admin-2fa' };
  } catch {
    return null;
  }
};

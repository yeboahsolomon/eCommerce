import { Request, Response } from 'express';
import { config } from '../config/env.js';

/**
 * Storefront auth cookies, shared by every route that signs a user in.
 *
 * - accessToken: short-lived (15 min), sent to every API route.
 * - refreshToken: rotated on each refresh, only sent to /api/auth.
 * - rememberMe: marks a persistent session so a refresh keeps the 7-day
 *   lifetime instead of silently downgrading to a browser-session cookie.
 */

const ACCESS_TOKEN_MAX_AGE = 15 * 60 * 1000;
const PERSISTENT_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const AUTH_PATH = '/api/auth';

const baseOptions = () => ({
  httpOnly: true,
  secure: config.nodeEnv === 'production',
});

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string, persist = false) {
  res.cookie('accessToken', accessToken, {
    ...baseOptions(),
    sameSite: 'lax',
    maxAge: ACCESS_TOKEN_MAX_AGE,
  });

  const refreshOptions = {
    ...baseOptions(),
    sameSite: 'strict' as const,
    path: AUTH_PATH,
    ...(persist ? { maxAge: PERSISTENT_MAX_AGE } : {}),
  };
  res.cookie('refreshToken', refreshToken, refreshOptions);

  if (persist) {
    res.cookie('rememberMe', '1', refreshOptions);
  } else {
    res.clearCookie('rememberMe', { path: AUTH_PATH });
  }
}

export function clearAuthCookies(res: Response) {
  res.clearCookie('accessToken');
  res.clearCookie('refreshToken', { path: AUTH_PATH });
  res.clearCookie('rememberMe', { path: AUTH_PATH });
}

/** Whether the current session was created with "Remember me". */
export function isPersistentSession(req: Request): boolean {
  return req.cookies?.rememberMe === '1';
}

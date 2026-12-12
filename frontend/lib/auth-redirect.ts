'use client';

import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Helpers for sending users to sign in and bringing them back afterwards.
 *
 * The destination travels as `?redirect=/some/path` on the login URL. It is
 * validated so only same-site paths are followed (no open redirects to other
 * domains, and never back into the auth pages themselves).
 */

const LOGIN_PATH = '/auth/login';

export function getSafeRedirect(value: string | null | undefined, fallback = '/'): string {
  if (!value) return fallback;
  let path: string;
  try {
    path = decodeURIComponent(value);
  } catch {
    return fallback;
  }
  // Must be a relative path on this site: "/x" but not "//evil.com" or "/\evil.com"
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return fallback;
  if (path.startsWith('/auth/')) return fallback;
  return path;
}

/** Login URL that returns to `returnTo` after a successful sign-in. */
export function loginHref(returnTo?: string | null, reason?: 'expired'): string {
  const params = new URLSearchParams();
  const safe = getSafeRedirect(returnTo, '');
  if (safe && safe !== '/') params.set('redirect', safe);
  if (reason) params.set('reason', reason);
  const qs = params.toString();
  return qs ? `${LOGIN_PATH}?${qs}` : LOGIN_PATH;
}

/** Same as loginHref, for the page currently being viewed (path + query). */
export function currentPath(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.pathname + window.location.search;
}

/**
 * Login link that brings the user back to the current page. Uses only the
 * pathname so it is safe in layout components (no Suspense boundary needed).
 */
export function useLoginHref(): string {
  const pathname = usePathname() || '/';
  return loginHref(pathname);
}

/** The ?redirect= target on an auth page (login/register), validated. */
export function useRedirectTarget(fallback = '/'): string {
  const searchParams = useSearchParams();
  return getSafeRedirect(searchParams.get('redirect'), fallback);
}

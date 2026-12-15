import type { Request } from 'express';

/**
 * The caller's IP address, for rate limits and security logs.
 *
 * Never read X-Forwarded-For directly: anyone can send that header, so a
 * script could pose as a new address on every request. Express works `req.ip`
 * out from the number of proxies we trust (TRUST_PROXY, see index.ts).
 */
export function clientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

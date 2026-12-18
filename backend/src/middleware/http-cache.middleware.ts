import type { NextFunction, Request, Response } from 'express';

/** The request may be from a signed-in person: an answer to it can be personal */
export function maySignedIn(req: Request): boolean {
  return Boolean(req.headers.authorization || req.cookies?.accessToken || req.cookies?.refreshToken);
}

/**
 * Lets browsers (and a CDN in front of the API) keep a public answer for a short while,
 * and use a stale copy while fetching a fresh one: repeat visits and quick back-and-forth
 * between pages don't ask the server again.
 *
 * personal: the route answers signed-in people differently (it uses optionalAuth). Their
 * answers are never stored by others, and shared caches keep one copy per visitor kind.
 */
export function publicCache(maxAgeSeconds: number, { personal = false } = {}) {
  const value = `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds * 5}`;
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') return next();
    if (personal) {
      res.vary('Authorization');
      res.vary('Cookie');
      if (maySignedIn(req)) {
        res.set('Cache-Control', 'private, no-cache');
        return next();
      }
    }
    // Errors are never kept: the next request must try again
    const send = res.send.bind(res);
    res.send = (body?: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300 && !res.get('Cache-Control')) res.set('Cache-Control', value);
      return send(body);
    };
    next();
  };
}

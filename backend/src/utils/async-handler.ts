import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Wrap an async route so a thrown error reaches the error handler. */
export const asyncHandler =
  (handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };

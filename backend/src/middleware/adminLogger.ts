import type { Request } from 'express';
import prisma from '../config/database.js';
import { clientIp } from '../utils/client-ip.js';

// ─────────────────────────────────────────────────────────────
// Admin Action Logger
// ─────────────────────────────────────────────────────────────
//
// `logAction(req, action, targetCollection, targetId, metadata?)` writes one
// entry to the `AdminLog` table. Fire-and-forget: it **never** throws.
// Never pass passwords, codes or tokens in `metadata`.
// ─────────────────────────────────────────────────────────────

/**
 * Standalone utility to log an admin action. Call this anywhere
 * inside a route handler or service layer.
 *
 * **Non-blocking** — the returned promise resolves immediately;
 * the database write happens asynchronously. The function never
 * throws regardless of database errors.
 *
 * @param req              The Express request (must have `req.admin` set)
 * @param action           Action name, e.g. `"APPROVED_SELLER"`
 * @param targetCollection Collection acted upon, e.g. `"SellerApplication"`
 * @param targetId         The ID of the target entity
 * @param metadata         Optional additional context to store
 *
 * @example
 * ```ts
 * logAction(req, 'APPROVED_SELLER', 'SellerApplication', id, { reason });
 * ```
 */
export function logAction(
  req: Request,
  action: string,
  targetCollection: string,
  targetId: string,
  metadata?: Record<string, unknown>
): void {
  try {
    const adminId = req.admin?.adminId ?? req.admin?.id ?? 'unknown';
    const adminEmail = req.admin?.email ?? 'unknown';

    const userAgent = (req.headers['user-agent'] || 'unknown').slice(0, 500);

    // Asynchronous — not awaited, not blocking
    prisma.adminLog
      .create({
        data: {
          adminId,
          adminEmail,
          action,
          targetCollection,
          targetId,
          metadata: metadata ? (metadata as any) : undefined,
          ip: clientIp(req),
          userAgent,
        },
      })
      .catch((err) => {
        console.error('[AdminLogger] logAction failed:', err);
      });
  } catch (err) {
    console.error('[AdminLogger] logAction unexpected error:', err);
  }
}

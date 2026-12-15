import type { Request } from 'express';
import prisma from '../config/database.js';
import { clientIp } from '../utils/client-ip.js';

// ─────────────────────────────────────────────────────────────
// Admin sessions
//
// Each sign-in has a row here, and the session token carries its id. The
// token alone isn't enough: the row must still be ACTIVE. That is what makes
// signing out, "sign out other sessions" and a password change take effect
// at once instead of when the 8-hour token runs out.
// ─────────────────────────────────────────────────────────────

export const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours, matches the JWT

/** Don't write "last seen" more often than this. */
const LAST_SEEN_INTERVAL_MS = 60 * 1000;

/** A rough browser / OS name for the sessions list. Display only. */
export function describeUserAgent(userAgent: string | undefined) {
  const ua = userAgent ?? '';
  const browser =
    /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : null;
  const os =
    /iPhone|iPad/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Linux/.test(ua) ? 'Linux'
    : null;
  const device = !ua ? null : /iPad/.test(ua) ? 'Tablet' : /Mobile|Android/.test(ua) ? 'Phone' : 'Computer';
  return { browser, os, device };
}

export const adminSessionService = {
  async create(admin: { id: string; email: string }, req: Request): Promise<string> {
    const userAgent = req.headers['user-agent'];
    const session = await prisma.adminSession.create({
      data: {
        adminId: admin.id,
        adminEmail: admin.email,
        ipAddress: clientIp(req),
        userAgent: userAgent?.slice(0, 500),
        ...describeUserAgent(userAgent),
        expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS),
      },
      select: { id: true },
    });
    return session.id;
  },

  /** Whether this session may still be used; notes that it was seen. */
  async isActive(sessionId: string, adminId: string): Promise<boolean> {
    const session = await prisma.adminSession.findUnique({
      where: { id: sessionId },
      select: { adminId: true, status: true, expiresAt: true, lastSeenAt: true },
    });
    const now = Date.now();
    if (!session || session.adminId !== adminId || session.status !== 'ACTIVE' || session.expiresAt.getTime() <= now) {
      return false;
    }
    if (now - session.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS) {
      prisma.adminSession
        .updateMany({ where: { id: sessionId }, data: { lastSeenAt: new Date(now) } })
        .catch((error) => console.error('Admin session last-seen update failed:', error));
    }
    return true;
  },

  /** The admin's sessions that can still be used, most recent first. */
  async listActive(adminId: string, currentSessionId: string) {
    const sessions = await prisma.adminSession.findMany({
      where: { adminId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
      select: { id: true, device: true, browser: true, os: true, ipAddress: true, lastSeenAt: true, createdAt: true, status: true },
    });
    return sessions.map((session) => ({ ...session, isCurrent: session.id === currentSessionId }));
  },

  /** End one of the admin's own sessions. False when there is no such active session. */
  async end(adminId: string, sessionId: string): Promise<boolean> {
    const { count } = await prisma.adminSession.updateMany({
      where: { id: sessionId, adminId, status: 'ACTIVE' },
      data: { status: 'TERMINATED' },
    });
    return count > 0;
  },

  /** End every session except the one in use. Returns how many were ended. */
  async endOthers(adminId: string, currentSessionId: string): Promise<number> {
    const { count } = await prisma.adminSession.updateMany({
      where: { adminId, status: 'ACTIVE', id: { not: currentSessionId } },
      data: { status: 'TERMINATED' },
    });
    return count;
  },
};

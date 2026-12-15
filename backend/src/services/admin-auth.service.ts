import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import prisma from '../config/database.js';
import { z } from 'zod';

const SALT_ROUNDS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

// bcrypt only looks at the first 72 bytes, so a longer password would be
// silently cut short.
export const adminPasswordSchema = z
  .string()
  .min(12, 'Use at least 12 characters')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Use at most 72 characters');

/** Hash of a random string, compared against when there is no such admin. */
let decoyHash: Promise<string> | null = null;

export const adminAuthService = {
  /** With no hash (no such admin) it takes just as long and returns false. */
  async comparePassword(password: string, hash: string | undefined): Promise<boolean> {
    if (hash) return bcrypt.compare(password, hash);
    decoyHash ??= bcrypt.hash(randomUUID(), SALT_ROUNDS);
    await bcrypt.compare(password, await decoyHash);
    return false;
  },

  /** Whether this is the admin's current password. */
  async checkPassword(adminId: string, password: string): Promise<boolean> {
    const admin = await prisma.superAdmin.findUnique({ where: { id: adminId }, select: { passwordHash: true } });
    return admin ? bcrypt.compare(password, admin.passwordHash) : false;
  },

  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, SALT_ROUNDS);
  },

  async getAdminByEmail(email: string) {
    return prisma.superAdmin.findUnique({
      where: { email: email.toLowerCase() },
    });
  },

  async getAdminById(id: string) {
    return prisma.superAdmin.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        avatarUrl: true,
        isActive: true,
        lastLoginAt: true,
        lastLoginIP: true,
        createdAt: true,
      },
    });
  },

  /**
   * Count a wrong password or wrong second-factor code. Both share one
   * counter, and it is incremented in the database so that parallel guesses
   * all count. Returns true when the account is now locked.
   */
  async recordFailedAttempt(adminId: string): Promise<boolean> {
    const { failedLoginAttempts } = await prisma.superAdmin.update({
      where: { id: adminId },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true },
    });
    if (failedLoginAttempts < MAX_FAILED_ATTEMPTS) return false;

    await prisma.superAdmin.update({
      where: { id: adminId },
      data: { lockedUntil: new Date(Date.now() + LOCKOUT_MS) },
    });
    return true;
  },

  async handleSuccessfulLogin(adminId: string, ipAddress: string) {
    await prisma.superAdmin.update({
      where: { id: adminId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        lastLoginIP: ipAddress,
      },
    });
  },
};

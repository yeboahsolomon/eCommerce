import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import prisma from '../config/database.js';
import { config } from '../config/env.js';
import { ApiError } from '../middleware/error.middleware.js';
import { localGhanaPhone } from '../utils/phone.js';
import { sendWhatsAppCode } from './whatsapp.service.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CODE_LIFETIME = 10 * MINUTE;
const RESEND_AFTER = MINUTE;
const MAX_TRIES = 5;
/** Codes a day, for one account and for one number: messages cost money, and nobody should be flooded. */
const MAX_CODES = 10;

/** Keyed, so six digits can't be worked out from a leaked table. */
const hashCode = (userId: string, phone: string, code: string) =>
  createHmac('sha256', config.jwtSecret).update(`phone-code:${userId}:${phone}:${code}`).digest('hex');

function requirePhone(input: string): string {
  const phone = localGhanaPhone(input);
  if (!phone) throw new ApiError(400, 'Enter a Ghana mobile number, like 0244123456.');
  return phone;
}

export const phoneVerificationService = {
  /**
   * Send a code over WhatsApp. Asking again within a minute sends nothing new:
   * the code already on its way still works.
   */
  async sendCode(userId: string, input: string) {
    const phone = requirePhone(input);
    const now = Date.now();
    await prisma.phoneCode.deleteMany({ where: { createdAt: { lt: new Date(now - DAY) } } });

    const latest = await prisma.phoneCode.findFirst({ where: { userId, phone }, orderBy: { createdAt: 'desc' } });
    const wait = latest ? latest.createdAt.getTime() + RESEND_AFTER - now : 0;
    if (wait > 0) return { phone, sent: false, resendInSeconds: Math.ceil(wait / 1000) };

    const [byUser, toPhone] = await Promise.all([
      prisma.phoneCode.count({ where: { userId } }),
      prisma.phoneCode.count({ where: { phone } }),
    ]);
    if (byUser >= MAX_CODES || toPhone >= MAX_CODES) {
      throw new ApiError(429, 'Too many codes were sent today. Please try again tomorrow.');
    }

    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const row = await prisma.phoneCode.create({
      data: { userId, phone, codeHash: hashCode(userId, phone, code), expiresAt: new Date(now + CODE_LIFETIME) },
    });
    try {
      await sendWhatsAppCode(phone, code);
    } catch (error) {
      // Nothing went out, so the person may try again straight away.
      await prisma.phoneCode.deleteMany({ where: { id: row.id } });
      throw error;
    }
    return { phone, sent: true, resendInSeconds: RESEND_AFTER / 1000 };
  },

  /** Check a code; the right one makes this the account's verified number. */
  async verifyCode(userId: string, input: string, code: string) {
    const phone = requirePhone(input);
    const latest = await prisma.phoneCode.findFirst({ where: { userId, phone }, orderBy: { createdAt: 'desc' } });
    if (!latest || latest.expiresAt < new Date()) throw new ApiError(400, 'This code has expired. Ask for a new one.');

    // Counted before the check and in one statement, so parallel guesses can't slip past the limit.
    const { count } = await prisma.phoneCode.updateMany({
      where: { id: latest.id, tries: { lt: MAX_TRIES } },
      data: { tries: { increment: 1 } },
    });
    if (count === 0) throw new ApiError(400, 'Too many wrong tries. Ask for a new code.');
    if (!timingSafeEqual(Buffer.from(latest.codeHash, 'hex'), Buffer.from(hashCode(userId, phone, code), 'hex'))) {
      throw new ApiError(400, "That code isn't right. Check it and try again.");
    }

    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { phone, phoneVerified: true } }),
      // Used up. The rows stay until tomorrow, so the daily limit still counts them.
      prisma.phoneCode.updateMany({ where: { userId }, data: { expiresAt: new Date(0) } }),
    ]);
    return { phone, phoneVerified: true };
  },
};

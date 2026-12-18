import crypto from 'crypto';
import QRCode from 'qrcode';
import prisma from '../config/database.js';
import { config } from '../config/env.js';
import { platformName } from './branding.service.js';
import {
  buildOtpAuthUri,
  generateTotpSecret,
  verifyTotp,
} from '../utils/totp.js';

// ─────────────────────────────────────────────────────────────
// Admin two-factor authentication
//
// Secrets are kept encrypted (AES-256-GCM) so a database dump alone
// can't be used to mint codes. Recovery codes are kept only as
// HMAC-SHA256 digests under the same key, and each works once.
// ─────────────────────────────────────────────────────────────

export const RECOVERY_CODE_COUNT = 10;

let cachedKey: Buffer | null = null;

function encryptionKey(): Buffer {
  if (cachedKey) return cachedKey;
  let raw = config.admin2faEncryptionKey;
  if (!raw) {
    if (config.nodeEnv === 'production') {
      throw new Error('ADMIN_2FA_ENCRYPTION_KEY environment variable is not defined');
    }
    // Development and tests only. Never relied on in production (see above).
    raw = config.adminJwtSecret || (config.nodeEnv === 'test' ? 'test_admin_2fa_key' : undefined);
    if (!raw) throw new Error('ADMIN_2FA_ENCRYPTION_KEY environment variable is not defined');
  }
  cachedKey = crypto.createHash('sha256').update(raw).digest();
  return cachedKey;
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join(':');
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, ciphertext] = stored.split(':');
  if (version !== 'v1' || !iv || !tag || !ciphertext) {
    throw new Error('Unrecognised two-factor secret format');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

/** Normalise a typed recovery code: case, spaces and dashes don't matter. */
function normaliseRecoveryCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function hashRecoveryCode(code: string): string {
  return crypto.createHmac('sha256', encryptionKey()).update(normaliseRecoveryCode(code)).digest('hex');
}

/** Ten codes like `k7m2p-9xq4t` (50 random bits each), unambiguous characters only. */
export function generateRecoveryCodes(): string[] {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    let code = '';
    for (let i = 0; i < 10; i++) code += alphabet[crypto.randomInt(alphabet.length)];
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  });
}

/** Group a base32 secret in fours for typing it in by hand. */
function formatManualKey(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret;
}

export type TwoFactorCheck =
  | { ok: true; method: 'totp' | 'recovery'; recoveryCodesRemaining: number }
  | { ok: false };

export const admin2faService = {
  /**
   * Start enrolment: make a new secret, keep it as pending (encrypted) and
   * return what the admin needs to add it to their authenticator app.
   * Calling it again replaces the pending secret.
   */
  async beginSetup(admin: { id: string; email: string }) {
    const secret = generateTotpSecret();
    await prisma.superAdmin.update({
      where: { id: admin.id },
      data: { twoFactorPendingSecret: encryptSecret(secret) },
    });

    const issuer = `${platformName()} Admin`;
    const otpauthUrl = buildOtpAuthUri(secret, admin.email, issuer);
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 240 });

    return { qrCodeDataUrl, manualEntryKey: formatManualKey(secret), issuer, accountName: admin.email };
  },

  /**
   * Finish enrolment: the code must come from the pending secret. Turns 2FA
   * on and returns the recovery codes (shown to the admin once, never again).
   * Returns null when the code is wrong or there is nothing pending.
   */
  async confirmSetup(adminId: string, code: string): Promise<string[] | null> {
    const admin = await prisma.superAdmin.findUnique({
      where: { id: adminId },
      select: { twoFactorPendingSecret: true },
    });
    if (!admin?.twoFactorPendingSecret) return null;

    const encrypted = admin.twoFactorPendingSecret;
    const step = verifyTotp(decryptSecret(encrypted), code);
    if (step === null) return null;

    const recoveryCodes = generateRecoveryCodes();
    // Only succeeds if the pending secret is still the one we checked against.
    const result = await prisma.superAdmin.updateMany({
      where: { id: adminId, twoFactorPendingSecret: encrypted },
      data: {
        twoFactorEnabled: true,
        twoFactorSecret: encrypted,
        twoFactorPendingSecret: null,
        twoFactorLastStep: step,
        twoFactorEnabledAt: new Date(),
        twoFactorRecoveryCodes: recoveryCodes.map(hashRecoveryCode),
      },
    });
    return result.count === 1 ? recoveryCodes : null;
  },

  /** Check an authenticator code, refusing one that was already used. */
  async verifyCode(adminId: string, code: string): Promise<TwoFactorCheck> {
    const admin = await prisma.superAdmin.findUnique({
      where: { id: adminId },
      select: { twoFactorEnabled: true, twoFactorSecret: true, twoFactorRecoveryCodes: true },
    });
    if (!admin?.twoFactorEnabled || !admin.twoFactorSecret) return { ok: false };

    const step = verifyTotp(decryptSecret(admin.twoFactorSecret), code);
    if (step === null) return { ok: false };

    // Atomic: two requests with the same code can't both pass.
    const result = await prisma.superAdmin.updateMany({
      where: {
        id: adminId,
        OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }],
      },
      data: { twoFactorLastStep: step },
    });
    if (result.count !== 1) return { ok: false };

    return { ok: true, method: 'totp', recoveryCodesRemaining: admin.twoFactorRecoveryCodes.length };
  },

  /** Check a recovery code and use it up. */
  async verifyRecoveryCode(adminId: string, code: string): Promise<TwoFactorCheck> {
    if (normaliseRecoveryCode(code).length !== 10) return { ok: false };

    const admin = await prisma.superAdmin.findUnique({
      where: { id: adminId },
      select: { twoFactorEnabled: true, twoFactorRecoveryCodes: true },
    });
    if (!admin?.twoFactorEnabled) return { ok: false };

    const hash = hashRecoveryCode(code);
    const given = Buffer.from(hash, 'hex');
    const match = admin.twoFactorRecoveryCodes.find((stored) => {
      const candidate = Buffer.from(stored, 'hex');
      return candidate.length === given.length && crypto.timingSafeEqual(candidate, given);
    });
    if (!match) return { ok: false };

    const remaining = admin.twoFactorRecoveryCodes.filter((stored) => stored !== match);
    // Only succeeds if the list is unchanged since we read it, so a code can't be used twice.
    const result = await prisma.superAdmin.updateMany({
      where: { id: adminId, twoFactorRecoveryCodes: { equals: admin.twoFactorRecoveryCodes } },
      data: { twoFactorRecoveryCodes: remaining },
    });
    if (result.count !== 1) return { ok: false };

    return { ok: true, method: 'recovery', recoveryCodesRemaining: remaining.length };
  },

  /** Replace every recovery code with a new set. */
  async regenerateRecoveryCodes(adminId: string): Promise<string[]> {
    const recoveryCodes = generateRecoveryCodes();
    await prisma.superAdmin.update({
      where: { id: adminId },
      data: { twoFactorRecoveryCodes: recoveryCodes.map(hashRecoveryCode) },
    });
    return recoveryCodes;
  },

  async getStatus(adminId: string) {
    const admin = await prisma.superAdmin.findUnique({
      where: { id: adminId },
      select: { twoFactorEnabled: true, twoFactorEnabledAt: true, twoFactorRecoveryCodes: true },
    });
    return {
      enabled: admin?.twoFactorEnabled ?? false,
      enabledAt: admin?.twoFactorEnabledAt ?? null,
      recoveryCodesRemaining: admin?.twoFactorRecoveryCodes.length ?? 0,
    };
  },
};

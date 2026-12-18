import { Router } from 'express';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { ApiError } from '../../middleware/error.middleware.js';
import { logAction } from '../../middleware/adminLogger.js';
import { adminTwoFactorLimiter } from '../../middleware/adminRateLimit.js';
import { validate } from '../../middleware/validate.middleware.js';
import { adminAuthService } from '../../services/admin-auth.service.js';
import { removeSampleData, sampleDataStatus } from '../../services/sample-data.service.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { config } from '../../config/env.js';
import {
  PLATFORM_NAME_MAX,
  PLATFORM_NAME_PATTERN,
  PLATFORM_SELLER_SLUG,
  PLATFORM_TAGLINE_MAX,
  PLATFORM_TAGLINE_PATTERN,
  officialStoreName,
  rememberBranding,
} from '../../services/branding.service.js';

const router = Router();

const PROFILE_FIELDS = { id: true, name: true, email: true, phone: true, avatarUrl: true, lastLoginAt: true } as const;

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(254),
  phone: z.string().trim().max(20).nullish(),
  /** Needed only to change the email, which is what you sign in with. */
  currentPassword: z.string().max(200).optional(),
});

// PlatformSettings also has maintenanceMode, autoApproveSellers,
// maxProductsPerSeller and payoutProcessingDays, but nothing reads them, so
// they can't be changed here until something does.
const platformNameSchema = z
  .string()
  .transform((v) => v.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(2, 'Use at least 2 characters')
      .max(PLATFORM_NAME_MAX, `Use at most ${PLATFORM_NAME_MAX} characters`)
      .regex(PLATFORM_NAME_PATTERN, "Use letters, numbers and spaces, with . & ' - inside the name"),
  );

const platformTaglineSchema = z
  .string()
  .transform((v) => v.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(2, 'Use at least 2 characters')
      .max(PLATFORM_TAGLINE_MAX, `Use at most ${PLATFORM_TAGLINE_MAX} characters`)
      .regex(PLATFORM_TAGLINE_PATTERN, 'Use letters, numbers, spaces and everyday punctuation'),
  );

const updateConfigSchema = z
  .object({
    commissionRate: z.number().min(0).max(50).optional(),
    /** null: back to the name in the APP_NAME setting */
    platformName: platformNameSchema.nullable().optional(),
    /** null: back to the tagline in the APP_TAGLINE setting */
    platformTagline: platformTaglineSchema.nullable().optional(),
    payOnDeliveryEnabled: z.boolean().optional(),
    /** Pesewas; null: no limit. ₵1 to ₵1,000,000 */
    payOnDeliveryMaxInPesewas: z.number().int().min(100).max(100_000_000).nullable().optional(),
  })
  .refine((v) => Object.values(v).some((value) => value !== undefined), 'Nothing to change');

const withDefaults = <T extends object>(settings: T) => ({
  ...settings,
  defaultPlatformName: config.appName,
  defaultPlatformTagline: config.appTagline,
});

// ==================== PROFILE ====================
// Passwords and sessions are under /api/admin/auth.

router.get('/profile', asyncHandler(async (req, res) => {
  const admin = await prisma.superAdmin.findUnique({ where: { id: req.admin!.id }, select: PROFILE_FIELDS });
  res.json({ success: true, data: admin });
}));

router.put('/profile', adminTwoFactorLimiter, validate(updateProfileSchema), asyncHandler(async (req, res) => {
  const { name, email, phone, currentPassword } = req.body as z.infer<typeof updateProfileSchema>;
  const { id: adminId, email: oldEmail } = req.admin!;

  // An open session alone must not be enough to take the account over.
  if (email !== oldEmail && !(currentPassword && (await adminAuthService.checkPassword(adminId, currentPassword)))) {
    throw new ApiError(400, 'Enter your current password to change your email.');
  }

  const admin = await prisma.superAdmin.update({
    where: { id: adminId },
    data: { name, email, phone: phone || null },
    select: PROFILE_FIELDS,
  });
  logAction(req, 'UPDATE_ADMIN_PROFILE', 'super_admin', adminId, email !== oldEmail ? { oldEmail, newEmail: email } : undefined);
  res.json({ success: true, message: 'Profile updated', data: admin });
}));

// ==================== PLATFORM CONFIG ====================

router.get('/config', asyncHandler(async (_req, res) => {
  const settings = await prisma.platformSettings.upsert({ where: { id: 'global' }, update: {}, create: { id: 'global' } });
  res.json({ success: true, data: withDefaults(settings) });
}));

router.put('/config', validate(updateConfigSchema), asyncHandler(async (req, res) => {
  const changes = req.body as z.infer<typeof updateConfigSchema>;
  const data = { ...changes, updatedBy: req.admin!.id };
  const { settings, oldName, oldTagline } = await prisma.$transaction(async (tx) => {
    const before = await tx.platformSettings.findUnique({
      where: { id: 'global' },
      select: { platformName: true, platformTagline: true },
    });
    const settings = await tx.platformSettings.upsert({
      where: { id: 'global' },
      update: data,
      create: { id: 'global', ...data },
    });
    const oldName = before?.platformName || config.appName;
    const newName = settings.platformName || config.appName;
    if (changes.platformName !== undefined && newName !== oldName) {
      // The platform's own store carries its name, unless someone renamed the store
      await tx.sellerProfile.updateMany({
        where: { slug: PLATFORM_SELLER_SLUG, businessName: officialStoreName(oldName) },
        data: { businessName: officialStoreName(newName), description: `Official ${newName} store` },
      });
    }
    return { settings, oldName, oldTagline: before?.platformTagline || config.appTagline };
  });
  if (changes.platformName !== undefined || changes.platformTagline !== undefined) {
    rememberBranding({ platformName: settings.platformName, platformTagline: settings.platformTagline });
  }
  logAction(req, 'UPDATE_PLATFORM_SETTINGS', 'platform_settings', 'global', {
    ...changes,
    ...(changes.platformName !== undefined && { oldPlatformName: oldName }),
    ...(changes.platformTagline !== undefined && { oldPlatformTagline: oldTagline }),
  });
  res.json({ success: true, message: 'Settings saved', data: withDefaults(settings) });
}));

// ==================== SAMPLE DATA ====================

const removeSampleDataSchema = z.object({ password: z.string().min(1).max(200), categories: z.boolean().default(false) });

router.get('/sample-data', asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await sampleDataStatus() });
}));

router.post('/sample-data/remove', adminTwoFactorLimiter, validate(removeSampleDataSchema), asyncHandler(async (req, res) => {
  const { password, categories } = req.body as z.infer<typeof removeSampleDataSchema>;
  if (!(await adminAuthService.checkPassword(req.admin!.id, password))) {
    throw new ApiError(400, 'That password is not correct.');
  }
  const removed = await removeSampleData({ categories });
  logAction(req, 'REMOVE_SAMPLE_DATA', 'platform_settings', 'global', removed);
  res.json({ success: true, message: 'Sample data removed', data: removed });
}));

export default router;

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
const updateConfigSchema = z.object({ commissionRate: z.number().min(0).max(50) });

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
  const config = await prisma.platformSettings.upsert({ where: { id: 'global' }, update: {}, create: { id: 'global' } });
  res.json({ success: true, data: config });
}));

router.put('/config', validate(updateConfigSchema), asyncHandler(async (req, res) => {
  const changes = req.body as z.infer<typeof updateConfigSchema>;
  const data = { ...changes, updatedBy: req.admin!.id };
  const config = await prisma.platformSettings.upsert({
    where: { id: 'global' },
    update: data,
    create: { id: 'global', ...data },
  });
  logAction(req, 'UPDATE_PLATFORM_SETTINGS', 'platform_settings', 'global', changes);
  res.json({ success: true, message: 'Settings saved', data: config });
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

import { Router } from 'express';
import { publicCache } from '../middleware/http-cache.middleware.js';
import prisma from '../config/database.js';
import { optionalAuth } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/async-handler.js';

const router = Router();

/**
 * GET /api/announcements
 * What the store shows this visitor right now, newest first: announcements for
 * everyone, plus those for sellers or for buyers (which includes guests).
 * Admins write them under /api/admin/announcements.
 */
router.get('/', publicCache(120, { personal: true }), optionalAuth, asyncHandler(async (req, res) => {
  const now = new Date();
  const announcements = await prisma.announcement.findMany({
    where: {
      isActive: true,
      publishAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      targetRole: { in: ['ALL', req.user?.role === 'SELLER' ? 'SELLERS' : 'BUYERS'] },
    },
    orderBy: { publishAt: 'desc' },
    take: 5,
    select: { id: true, title: true, content: true },
  });

  res.setHeader('Cache-Control', 'private, no-cache');
  res.json({
    success: true,
    data: announcements.map(({ content, ...a }) => ({ ...a, message: content })),
  });
}));

export default router;

import { Router } from 'express';
import { AnnouncementTarget, type Announcement, type Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { logAction } from '../../middleware/adminLogger.js';
import { validate } from '../../middleware/validate.middleware.js';
import { asyncHandler } from '../../utils/async-handler.js';

const router = Router();

const MAX_ROWS = 200;

const announcementSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(200),
  message: z.string().trim().min(1, 'Enter a message').max(5000),
  target: z.nativeEnum(AnnouncementTarget).default('ALL'),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('INACTIVE'),
  expiresAt: z.coerce.date().nullish(),
});

// An update changes only the fields it sends.
const updateAnnouncementSchema = z.object({
  title: announcementSchema.shape.title.optional(),
  message: announcementSchema.shape.message.optional(),
  target: z.nativeEnum(AnnouncementTarget).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  expiresAt: announcementSchema.shape.expiresAt,
});

/** The names the dashboard uses, which differ from the table's columns. */
function toResponse(a: Announcement) {
  return {
    id: a.id,
    title: a.title,
    message: a.content,
    target: a.targetRole,
    status: a.isActive ? 'ACTIVE' : 'INACTIVE',
    date: a.createdAt.toISOString(),
    expiresAt: a.expiresAt?.toISOString(),
  };
}

router.get('/', asyncHandler(async (_req, res) => {
  const announcements = await prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: MAX_ROWS });
  res.json({ success: true, data: announcements.map(toResponse) });
}));

router.post('/', validate(announcementSchema as z.ZodType), asyncHandler(async (req, res) => {
  const input = req.body as z.infer<typeof announcementSchema>;
  const announcement = await prisma.announcement.create({
    data: {
      title: input.title,
      content: input.message,
      targetRole: input.target,
      isActive: input.status === 'ACTIVE',
      expiresAt: input.expiresAt ?? null,
      authorId: req.admin!.id,
    },
  });
  logAction(req, 'CREATE_ANNOUNCEMENT', 'announcement', announcement.id, { title: input.title, target: input.target });
  res.status(201).json({ success: true, data: toResponse(announcement) });
}));

router.put('/:id', validate(updateAnnouncementSchema as z.ZodType), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const input = req.body as z.infer<typeof updateAnnouncementSchema>;
  const data: Prisma.AnnouncementUpdateInput = {
    title: input.title,
    content: input.message,
    targetRole: input.target,
    isActive: input.status === undefined ? undefined : input.status === 'ACTIVE',
    expiresAt: input.expiresAt,
  };
  const announcement = await prisma.announcement.update({ where: { id }, data });
  logAction(req, 'UPDATE_ANNOUNCEMENT', 'announcement', id, { title: announcement.title, status: input.status });
  res.json({ success: true, data: toResponse(announcement) });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const announcement = await prisma.announcement.delete({ where: { id } });
  logAction(req, 'DELETE_ANNOUNCEMENT', 'announcement', id, { title: announcement.title });
  res.json({ success: true, data: null });
}));

export default router;

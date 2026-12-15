import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.middleware.js';
import { adminNotificationsService, NOTIFICATION_TYPES } from '../../services/admin-notifications.service.js';
import { asyncHandler } from '../../utils/async-handler.js';

const router = Router();

const readSchema = z.object({
  key: z.string().max(80).regex(new RegExp(`^(${NOTIFICATION_TYPES.join('|')}):[A-Za-z0-9_-]+$`), 'Unknown notification'),
});
const readAllSchema = z.object({ upTo: z.coerce.date() });

router.get('/', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await adminNotificationsService.getAll(req.admin!.id) });
}));

// Just the badge number: asked for every minute on every admin page.
router.get('/unread-count', asyncHandler(async (req, res) => {
  res.json({ success: true, data: { count: await adminNotificationsService.getUnreadCount(req.admin!.id) } });
}));

router.put('/read', validate(readSchema), asyncHandler(async (req, res) => {
  await adminNotificationsService.markRead(req.admin!.id, req.body.key);
  res.json({ success: true });
}));

router.put('/read-all', validate(readAllSchema), asyncHandler(async (req, res) => {
  await adminNotificationsService.markAllRead(req.admin!.id, req.body.upTo);
  res.json({ success: true });
}));

export default router;

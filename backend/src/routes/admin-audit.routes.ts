import { Router } from 'express';
import { prisma } from '../config/database.js';
import { getActivityLogs, getSecurityLogs } from '../services/admin-activity.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { queryPage, queryText } from '../utils/query-params.js';

const router = Router();

// NOTE: Authentication is applied by the centralized admin router
// in routes/admin/index.ts — do NOT add router.use(requireSuperAdmin) here.

// What admins did
router.get('/', asyncHandler(async (req, res) => {
  const data = await getActivityLogs({
    entityType: queryText(req.query.entityType),
    action: queryText(req.query.action),
    ...queryPage(req),
  });
  res.json({ success: true, data });
}));

// Sign-in attempts
router.get('/security-logs', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await getSecurityLogs(queryPage(req)) });
}));

// Stock changes
router.get('/inventory', asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req);
  const where = { productId: queryText(req.query.productId), action: queryText(req.query.action) };

  const [logs, total] = await Promise.all([
    prisma.inventoryLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.inventoryLog.count({ where }),
  ]);
  res.json({ success: true, data: { logs, pagination: { page, limit, total, pages: Math.ceil(total / limit) } } });
}));

export default router;

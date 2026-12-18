import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.middleware.js';
import { logAction } from '../../middleware/adminLogger.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { queryOneOf, queryPage } from '../../utils/query-params.js';
import { paymentAlertsService } from '../../services/payment-alerts.service.js';

// Payment problems waiting for a person: see services/payment-alerts.service.ts
const router = Router();

const resolveSchema = z.object({
  note: z.string().trim().min(3, 'Say what was done').max(400),
});
const refundSchema = z.object({
  note: z.string().trim().max(300).optional(),
});

// GET /api/admin/payment-alerts?status=open|resolved|all
router.get('/', asyncHandler(async (req, res) => {
  const status = queryOneOf(req.query.status, ['open', 'resolved', 'all'] as const) ?? 'open';
  res.json({ success: true, data: await paymentAlertsService.list({ status, ...queryPage(req) }) });
}));

// POST /api/admin/payment-alerts/:id/resolve
router.post('/:id/resolve', validate(resolveSchema), asyncHandler(async (req, res) => {
  const alert = await paymentAlertsService.resolve(req.params.id, req.admin!.id, req.body.note);
  logAction(req, 'RESOLVE_PAYMENT_ALERT', 'payment_alert', alert.id, {
    kind: alert.kind, reference: alert.reference, note: req.body.note,
  });
  res.json({ success: true, data: alert, message: 'Marked as resolved' });
}));

// POST /api/admin/payment-alerts/:id/refund
router.post('/:id/refund', validate(refundSchema), asyncHandler(async (req, res) => {
  const alert = await paymentAlertsService.refund(req.params.id, req.admin!.id, req.body.note);
  logAction(req, 'REFUND_PAYMENT_ALERT', 'payment_alert', alert.id, {
    kind: alert.kind, reference: alert.reference, amountInPesewas: alert.amountInPesewas,
  });
  res.json({ success: true, data: alert, message: 'Refunded through Paystack' });
}));

export default router;

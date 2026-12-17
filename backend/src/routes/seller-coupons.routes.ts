import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireSellerStore } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { sellerCouponService } from '../services/seller-coupon.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { queryPage } from '../utils/query-params.js';

const pesewas = z.number().int().min(0).max(100_000_000);

const couponFields = z.object({
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.number().int('Use a whole number').positive('The discount must be more than 0').max(100_000_000),
  minOrderInPesewas: pesewas.nullish(),
  maxDiscountInPesewas: pesewas.nullish(),
  usageLimit: z.number().int().positive().max(1_000_000).nullish(),
  startsAt: z.iso.datetime().optional(),
  expiresAt: z.iso.datetime().nullish(),
  isActive: z.boolean().optional(),
  showOnStore: z.boolean().optional(),
});

const createSchema = couponFields.extend({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, 'Use 3 to 30 letters, numbers or dashes for the code'),
});

/** /api/seller/coupons: the signed-in seller's own coupons */
const router = Router();
router.use(authenticate, requireSellerStore);

router.get('/', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await sellerCouponService.list(req.user!.sellerProfile!.id, queryPage(req)) });
}));

router.post('/', validate(createSchema), asyncHandler(async (req, res) => {
  const coupon = await sellerCouponService.create(req.user!.sellerProfile!.id, req.body);
  res.status(201).json({ success: true, message: 'Coupon created', data: { coupon } });
}));

router.put('/:id', validate(couponFields.partial()), asyncHandler(async (req, res) => {
  const coupon = await sellerCouponService.update(req.user!.sellerProfile!.id, req.params.id, req.body);
  res.json({ success: true, message: 'Coupon saved', data: { coupon } });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  await sellerCouponService.remove(req.user!.sellerProfile!.id, req.params.id);
  res.json({ success: true, message: 'Coupon deleted' });
}));

export default router;

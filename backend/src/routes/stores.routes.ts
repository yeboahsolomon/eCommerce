import { Router } from 'express';
import { publicCache } from '../middleware/http-cache.middleware.js';
import { authenticate, optionalAuth } from '../middleware/auth.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { STORE_SORTS, storeService } from '../services/store.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { queryOneOf, queryPage, queryText } from '../utils/query-params.js';

/**
 * /api/stores: the stores as shoppers see them. Kept apart from /api/seller,
 * where a store called "Orders" or "Wallet" would hide behind the dashboard's own paths.
 * A store's products come from GET /api/products?seller=<slug>.
 */
const router = Router();

/** GET /api/stores?page=&limit=&search=&region=&sort=&following=true */
router.get('/', publicCache(60, { personal: true }), optionalAuth, asyncHandler(async (req, res) => {
  const following = req.query.following === 'true';
  if (following && !req.user) throw new ApiError(401, 'Sign in to see the stores you follow.');
  const data = await storeService.list({
    ...queryPage(req, { limit: 24, maxLimit: 100 }),
    search: queryText(req.query.search),
    region: queryText(req.query.region),
    sort: queryOneOf(req.query.sort, STORE_SORTS),
    followerId: following ? req.user!.id : undefined,
  });
  res.json({ success: true, data });
}));

router.get('/:slug', publicCache(60), asyncHandler(async (req, res) => {
  res.json({ success: true, data: { store: await storeService.bySlug(req.params.slug) } });
}));

router.get('/:slug/follow', authenticate, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await storeService.followStatus(req.user!.id, req.params.slug) });
}));

router.put('/:slug/follow', authenticate, asyncHandler(async (req, res) => {
  await storeService.follow(req.user!.id, req.params.slug);
  res.json({ success: true, message: 'You follow this store now' });
}));

router.delete('/:slug/follow', authenticate, asyncHandler(async (req, res) => {
  await storeService.unfollow(req.user!.id, req.params.slug);
  res.json({ success: true, message: 'You no longer follow this store' });
}));

export default router;

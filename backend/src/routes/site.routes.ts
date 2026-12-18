import { Router } from 'express';
import { publicCache } from '../middleware/http-cache.middleware.js';
import { loadBranding } from '../services/branding.service.js';
import { asyncHandler } from '../utils/async-handler.js';

const router = Router();

/** Public details of the platform, for the web pages: its name and tagline. */
router.get(
  '/',
  publicCache(60),
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await loadBranding() });
  }),
);

export default router;

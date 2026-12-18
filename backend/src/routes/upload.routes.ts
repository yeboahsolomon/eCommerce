
import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { r2Service } from '../services/r2.service.js';
import { v4 as uuidv4 } from 'uuid';
import { ApiError } from '../middleware/error.middleware.js';

const router = Router();

/**
 * Longest side kept for each kind of upload. Pages ask the image optimiser for smaller
 * copies, so these only need to be sharp at the largest size shown on a high-density screen.
 */
export const UPLOAD_MAX_SIZE: Record<string, number> = {
  product: 1600, // product page zoom and gallery
  banner: 2400, // store cover across a wide screen
  review: 1200,
  avatar: 512, // profile photos and store logos
};

// ==================== IMAGE UPLOAD ROUTES ====================

import { uploadSingleImageMemory } from '../middleware/multer.middleware.js';
import { config } from '../config/env.js';

/**
 * POST /api/upload/image
 * Generic image upload to Cloudflare R2
 */
router.post(
  '/image',
  authenticate,
  (req: Request, res: Response, next: NextFunction) => {
    uploadSingleImageMemory(req, res, async (err: any) => {
      if (err) return next(err);
      
      try {
        if (!req.file) {
          throw new ApiError(400, 'No image file provided');
        }

        const type = req.body?.type as string | undefined;
        // Every upload is stored as WebP, whatever it arrived as
        const name = `${uuidv4()}.webp`;
        const key =
          type === 'avatar' || type === 'banner'
            ? `avatars/${req.user!.id}/${name}`
            : type === 'review'
            ? `reviews/${req.user!.id}/${name}`
            : `products/${req.user?.sellerProfile?.id || req.user?.id || 'temp'}/${name}`;

        const url = await r2Service.uploadProcessedImage(req.file.buffer, key, type && Object.hasOwn(UPLOAD_MAX_SIZE, type) ? UPLOAD_MAX_SIZE[type] : UPLOAD_MAX_SIZE.product);

        res.status(201).json({
          success: true,
          data: {
            url,
            fileId: key, // Use R2 key as fileId
            publicId: key, // Mock publicId for compatibility
          },
        });
      } catch (error) {
        next(error);
      }
    });
  }
);

export default router;

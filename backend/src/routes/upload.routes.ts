
import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { r2Service } from '../services/r2.service.js';
import { v4 as uuidv4 } from 'uuid';
import { ApiError } from '../middleware/error.middleware.js';

const router = Router();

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

        const ext = req.file.originalname.split('.').pop() || 'webp';
        const uuid = uuidv4();
        const key =
          ['avatar', 'banner'].includes(req.body?.type)
            ? `avatars/${req.user!.id}/${uuid}.${ext}`
            : req.body?.type === 'review'
            ? `reviews/${req.user!.id}/${uuid}.webp`
            : `products/${req.user?.sellerProfile?.id || req.user?.id || 'temp'}/${uuid}.${ext}`;

        const url = await r2Service.uploadProcessedImage(req.file.buffer, key, req.file.mimetype, req.body?.type === 'banner' ? 1600 : 800);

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

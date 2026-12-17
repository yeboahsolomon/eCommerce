import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, requireSeller } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  updateSellerProfileSchema,
  sellerApplicationSchema,
  payoutAccountSchema,
  UpdateSellerProfileInput,
  SellerApplicationInput,
  PayoutAccountInput,
} from '../utils/validators.js';
import { SellerService } from '../services/seller.service.js';
import { uploadSellerDocuments, handleUploadError, getSellerDocUrl } from '../middleware/multer.middleware.js';
import { applicationLimiter, loginLimiter } from '../middleware/rate-limit.middleware.js';
import { emailService } from '../services/email.service.js';
import { hasPassword } from '../services/account.service.js';
import { confirmedGoogleEmail } from './google-auth.routes.js';
import { config } from '../config/env.js';
import prisma from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { closeSellerOrder, refundReturn } from '../services/seller-order.service.js';
import { returnService } from '../services/return.service.js';
import { queryOneOf, queryPage } from '../utils/query-params.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';

const router = Router();
const sellerService = new SellerService();

// ==================== SELLER APPLICATION ====================

/**
 * POST /api/seller/apply
 * Submit seller application (authenticated buyers only)
 */
router.post(
  '/apply',
  authenticate,
  applicationLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    uploadSellerDocuments(req, res, (err: any) => {
      if (err) return handleUploadError(err, req, res, next);
      next();
    });
  },
  validate(sellerApplicationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;

      // Only buyers can apply
      if (req.user!.role !== 'BUYER') {
        throw new ApiError(400, 'Only buyers can apply to become sellers. You are already a seller or admin.');
      }

      // Check for an open application. One awaiting review blocks a new one;
      // one where the admin asked for more information is updated and resubmitted.
      const existingApp = await prisma.sellerApplication.findFirst({
        where: {
          userId,
          status: { in: ['PENDING', 'REVIEWING', 'INFO_REQUESTED'] },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (existingApp && existingApp.status !== 'INFO_REQUESTED') {
        throw new ApiError(400, 'You already have an active application. Please wait for it to be reviewed.');
      }
      const resubmission = existingApp?.status === 'INFO_REQUESTED' ? existingApp : null;

      // Check store name uniqueness (ignoring the application being resubmitted)
      const storeTaken = await prisma.sellerApplication.findFirst({
        where: {
          storeName: req.body.storeName,
          status: { in: ['PENDING', 'REVIEWING', 'APPROVED', 'INFO_REQUESTED'] },
          ...(resubmission && { id: { not: resubmission.id } }),
        },
      });

      if (storeTaken) {
        throw new ApiError(400, 'This store name is already taken. Please choose another.');
      }

      // Also check against existing seller profiles
      const slug = req.body.storeName
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .trim();

      const slugTaken = await prisma.sellerProfile.findUnique({
        where: { slug },
      });

      if (slugTaken) {
        throw new ApiError(400, 'A seller with a similar store name already exists. Please choose a different name.');
      }

      // Handle uploaded files or URLs from body
      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      // Documents are accepted only as uploaded files (stored privately).
      // URLs in the body are ignored, so an applicant can't point the admin's
      // browser at an arbitrary address or a public copy of the card.
      let ghanaCardImageUrl: string | undefined;
      let ghanaCardBackImageUrl: string | undefined;
      let businessRegImageUrl: string | undefined;

      if (files?.ghanaCardImage?.[0]) {
        ghanaCardImageUrl = getSellerDocUrl(files.ghanaCardImage[0].filename, config.uploadsBaseUrl);
      }

      if (files?.ghanaCardBackImage?.[0]) {
        ghanaCardBackImageUrl = getSellerDocUrl(files.ghanaCardBackImage[0].filename, config.uploadsBaseUrl);
      }

      if (files?.businessRegImage?.[0]) {
        businessRegImageUrl = getSellerDocUrl(files.businessRegImage[0].filename, config.uploadsBaseUrl);
      }

      // On resubmission, keep documents that were not uploaded again
      if (resubmission) {
        ghanaCardImageUrl ||= resubmission.ghanaCardImageUrl ?? undefined;
        ghanaCardBackImageUrl ||= resubmission.ghanaCardBackImageUrl ?? undefined;
        businessRegImageUrl ||= resubmission.businessRegImageUrl ?? undefined;
      }

      if (!ghanaCardImageUrl || !ghanaCardBackImageUrl) {
        throw new ApiError(400, 'Please upload the front and back of your Ghana Card.');
      }

      // Business type validation: require business registration for BUSINESS type
      if (req.body.businessType === 'BUSINESS' && !businessRegImageUrl) {
        throw new ApiError(400, 'Business registration document is required for business accounts.');
      }

      const data: SellerApplicationInput = req.body;

      const applicationData = {
          storeName: data.storeName,
          businessType: data.businessType as any,
          businessEmail: data.businessEmail,
          businessPhone: data.businessPhone,
          ghanaCardNumber: data.ghanaCardNumber,
          businessAddress: data.businessAddress,
          ghanaRegion: data.ghanaRegion,
          mobileMoneyNumber: data.mobileMoneyNumber,
          mobileMoneyProvider: data.mobileMoneyProvider as any,
          ghanaCardImageUrl,
          ghanaCardBackImageUrl,
          businessRegImageUrl,
      };

      // Create the application, or send the updated one back for review
      const application = resubmission
        ? await prisma.sellerApplication.update({
            where: { id: resubmission.id },
            data: { ...applicationData, status: 'PENDING' },
          })
        : await prisma.sellerApplication.create({
            data: { userId, ...applicationData },
          });

      // Fetch user for email
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { firstName: true, lastName: true, email: true },
      });

      // Send emails (non-blocking)
      if (user) {
        emailService.sendApplicationReceivedEmail(
          user.email,
          user.firstName,
          data.storeName,
        ).catch(console.error);

        emailService.sendNewApplicationAdminEmail(
          config.adminEmail,
          `${user.firstName} ${user.lastName}`,
          data.storeName,
          application.id,
        ).catch(console.error);
      }

      res.status(resubmission ? 200 : 201).json({
        success: true,
        message: resubmission
          ? 'Your updated application has been sent back for review.'
          : 'Seller application submitted successfully! We will review it within 1-3 business days.',
        data: { application },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/seller/application-status
 * Check own application status
 */
router.get(
  '/application-status',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const applications = await prisma.sellerApplication.findMany({
        where: { userId: req.user!.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          storeName: true,
          businessType: true,
          ghanaRegion: true,
          rejectionReason: true,
          adminNotes: true,
          createdAt: true,
          updatedAt: true,
          reviewedAt: true,
        },
      });

      res.json({
        success: true,
        data: { 
          application: applications[0] || null,
          applications 
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==================== EXISTING ENDPOINTS ====================


// Everything from here to the public shop pages is the seller's own dashboard.

/**
 * GET /api/seller/me
 * The seller's own store, and whether payout changes need a password or a Google sign-in
 */
router.get('/me', authenticate, requireSeller, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const [profile, user] = await Promise.all([
      sellerService.getProfileByUserId(req.user!.id),
      prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { password: true } }),
    ]);
    if (!profile) throw new ApiError(404, 'Seller profile not found.');
    res.json({ success: true, data: { profile, hasPassword: hasPassword(user) } });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/seller/me
 * Update the store: only the fields sent are changed
 */
router.put('/me', authenticate, requireSeller, validate(updateSellerProfileSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await sellerService.updateProfile(req.user!.id, req.body as UpdateSellerProfileInput);
    res.json({ success: true, message: 'Store updated.', data: { profile } });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/seller/payout-account
 * body: { mobileMoneyProvider, mobileMoneyNumber, mobileMoneyName, password | googleCredential }
 */
router.put('/payout-account', loginLimiter, authenticate, requireSeller, validate(payoutAccountSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { password, googleCredential, ...account } = req.body as PayoutAccountInput;
    const googleEmail = googleCredential ? await confirmedGoogleEmail(googleCredential) : undefined;
    const profile = await sellerService.updatePayoutAccount(req.user!.id, account, { password, googleEmail });
    res.json({ success: true, message: 'Payout account updated.', data: { profile } });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/seller/stats
 * Get seller dashboard stats
 */
router.get(
  '/stats',
  authenticate,
  requireSeller,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const stats = await sellerService.getDashboardStats(req.user!.id);
      res.json({ success: true, data: stats });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/seller/orders
 * Get seller orders
 */
router.get(
  '/orders',
  authenticate,
  requireSeller,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const status = req.query.status as string;
      
      const result = await sellerService.getSellerOrders(req.user!.id, page, limit, status);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/seller/products
 * Get seller's own products
 */
router.get(
  '/products',
  authenticate,
  requireSeller,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const search = req.query.search as string;
      const status = req.query.status as string; // 'active', 'inactive', 'out_of_stock'

      if (!req.user!.sellerProfile) {
         return res.status(400).json({ success: false, message: 'Seller profile not found' });
      }

      // We need to implement getSellerProducts in SellerService or use Prisma directly here.
      // Since SellerService is imported, let's see if it has this method. 
      // I suspect it doesn't. I'll use sellerService.getSellerProducts if I add it, or just use Prisma here for speed if service is not easily modifiable.
      // But best practice is service. 
      // I'll call a new method on sellerService and then I'll have to update SellerService.
      // Wait, let's check `backend/src/services/seller.service.ts` first.
      
      const result = await sellerService.getSellerProducts(req.user!.sellerProfile.id, { page, limit, search, status });
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/seller/returns?status=
 * Return requests for this seller's items
 */
const RETURN_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'REFUNDED', 'CANCELLED'] as const;
const answerReturnSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().min(5, 'Tell the customer what happens next').max(1000),
});

router.get('/returns', authenticate, requireSeller, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sellerId = req.user!.sellerProfile?.id;
    if (!sellerId) throw new ApiError(404, 'Seller profile not found');
    const data = await returnService.listForSeller(sellerId, queryOneOf(req.query.status, RETURN_STATUSES), queryPage(req));
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/seller/returns/:id   body: { status: APPROVED | REJECTED, note }
 * The refund itself is POST /api/seller/returns/:id/refund, once the items are back.
 */
router.put('/returns/:id', authenticate, requireSeller, validate(answerReturnSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sellerId = req.user!.sellerProfile?.id;
    if (!sellerId) throw new ApiError(404, 'Seller profile not found');
    const data = await returnService.answer(sellerId, req.params.id, req.body.status, req.body.note);
    res.json({ success: true, message: 'The customer has been told.', data });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/seller/returns/:id/refund   body: { restock? }
 * The items are back: refund the customer for exactly those items.
 */
router.post('/returns/:id/refund', authenticate, requireSeller, validate(z.object({ restock: z.boolean().default(true) })), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sellerId = req.user!.sellerProfile?.id;
    if (!sellerId) throw new ApiError(404, 'Seller profile not found');
    const data = await refundReturn(sellerId, req.params.id, req.body.restock, req.user!.id);
    res.json({ success: true, message: 'Return refunded', data });
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /api/seller/orders/:id/status
 * body: { status, shippingMethod?, trackingNumber?, trackingUrl? }
 */
const orderStatusSchema = z.object({
  status: z.string(),
  shippingMethod: z.string().trim().max(100).optional(),
  trackingNumber: z.string().trim().max(100).optional(),
  // Shown to the buyer as a link, so only real web addresses.
  trackingUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(500)]).optional(),
});

router.patch(
  '/orders/:id/status',
  authenticate,
  requireSeller,
  validate(orderStatusSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { status, ...shipping } = req.body;

      const order = await sellerService.updateOrderStatus(req.user!.id, id, status, shipping);
      res.json({ success: true, message: 'Order status updated', data: { order } });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/seller/orders/:id/cancel   body: { reason }
 * POST /api/seller/orders/:id/refund   body: { reason, restock? }
 * The seller closes their own part of an order: the customer is refunded,
 * the seller's earnings for it are taken back, and stock is put back.
 * Cancel is for orders not yet shipped; refund for shipped or delivered ones.
 */
for (const kind of ['cancel', 'refund'] as const) {
  router.post(
    `/orders/:id/${kind}`,
    authenticate,
    requireSeller,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
        if (reason.length < 3 || reason.length > 500) {
          throw new ApiError(400, 'Give a reason between 3 and 500 characters. The customer will see it.');
        }
        if (req.body?.restock !== undefined && typeof req.body.restock !== 'boolean') {
          throw new ApiError(400, 'restock must be true or false');
        }

        const profile = await prisma.sellerProfile.findUnique({
          where: { userId: req.user!.id },
          select: { id: true },
        });
        if (!profile) throw new ApiError(404, 'Seller profile not found');

        const result = await closeSellerOrder(
          profile.id,
          req.params.id,
          { kind: kind === 'cancel' ? 'CANCEL' : 'REFUND', reason, restock: req.body?.restock },
          req.user!.id,
        );
        res.json({
          success: true,
          message: kind === 'cancel' ? 'Order cancelled' : 'Order refunded',
          data: result,
        });
      } catch (error) {
        next(error);
      }
    }
  );
}



/**
 * GET /api/seller/wallet
 * Get seller wallet balance and history
 */
router.get(
  '/wallet',
  authenticate,
  requireSeller,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await sellerService.getSellerWallet(req.user!.id);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/seller/:slug
 * Public seller profile view
 */
router.get(
  '/:slug',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { slug } = req.params;
      const profile = await sellerService.getProfileBySlug(slug);
      
      if (!profile) {
        return res.status(404).json({
          success: false,
          message: 'Seller not found.',
        });
      }
      
      res.json({
        success: true,
        data: { profile },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/seller/:slug/products
 * Public: get products for a seller's shop page
 */
router.get(
  '/:slug/products',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { slug } = req.params;
      const page = parseInt(req.query.page as string) || 1;
      const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);
      const sort = (req.query.sort as string) || 'newest';
      const search = req.query.search as string;
      const category = req.query.category as string;

      // Find seller by slug
      const seller = await prisma.sellerProfile.findUnique({
        where: { slug },
        select: { id: true },
      });

      if (!seller) {
        return res.status(404).json({ success: false, message: 'Seller not found' });
      }

      // Build product query
      const where: any = {
        sellerId: seller.id,
        ...VISIBLE_PRODUCT,
      };

      if (search) {
        where.OR = [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ];
      }

      if (category) {
        where.category = { slug: category };
      }

      // Sort options
      let orderBy: any = { createdAt: 'desc' };
      switch (sort) {
        case 'price_asc': orderBy = { priceInPesewas: 'asc' }; break;
        case 'price_desc': orderBy = { priceInPesewas: 'desc' }; break;
        case 'popular': orderBy = { salesCount: 'desc' }; break;
        case 'rating': orderBy = { averageRating: 'desc' }; break;
        case 'newest':
        default: orderBy = { createdAt: 'desc' }; break;
      }

      const [products, total] = await Promise.all([
        prisma.product.findMany({
          where,
          include: {
            category: { select: { id: true, name: true, slug: true } },
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
            seller: { select: { id: true, businessName: true, slug: true } },
          },
          orderBy,
          take: limit,
          skip: (page - 1) * limit,
        }),
        prisma.product.count({ where }),
      ]);

      res.json({
        success: true,
        data: {
          products: products.map((p) => ({
            ...p,
            image: p.images[0]?.url || null,
          })),
          pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit),
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

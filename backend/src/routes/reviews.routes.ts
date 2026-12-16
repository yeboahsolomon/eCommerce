import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { authMiddleware, requireSeller } from '../middleware/auth.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { optionalAuth } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { z } from 'zod';
import { queryPage } from '../utils/query-params.js';

const router = Router();

// ==================== VALIDATION SCHEMAS ====================

const createReviewSchema = z.object({
  rating: z.number().int().min(1).max(5, 'Rating must be between 1 and 5'),
  title: z.string().min(3, 'Title must be at least 3 characters').max(100).optional(),
  comment: z.string().min(10, 'Review must be at least 10 characters').max(1000).optional(),
});

const createSellerReviewSchema = z.object({
  rating: z.number().int().min(1).max(5, 'Rating must be between 1 and 5'),
  comment: z.string().min(5, 'Comment must be at least 5 characters').max(1000).optional(),
});

const updateReviewSchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  title: z.string().min(3).max(100).optional(),
  comment: z.string().min(10).max(1000).optional(),
});

const replySchema = z.object({
  reply: z.string().trim().min(2, 'Write a reply').max(1000),
});

// ==================== ROUTES ====================

// Get reviews for a product (public)
router.get(
  '/product/:productId',
  optionalAuth,
  async (req: Request, res: Response) => {
    try {
      const { productId } = req.params;
      const viewerId = req.user?.id ?? '';
      const { page, limit } = queryPage(req, { limit: 10, maxLimit: 50 });
      const sort = (req.query.sort as string) || 'recent';
      const rating = req.query.rating ? parseInt(req.query.rating as string) : undefined;

      // Build where clause
      const where: any = {
        productId,
        isApproved: true, // Only show approved reviews
      };

      if (rating) {
        where.rating = rating;
      }

      // Build order by
      let orderBy: any = { createdAt: 'desc' };
      if (sort === 'rating_high') {
        orderBy = { rating: 'desc' };
      } else if (sort === 'rating_low') {
        orderBy = { rating: 'asc' };
      } else if (sort === 'helpful') {
        orderBy = [{ helpfulCount: 'desc' }, { createdAt: 'desc' }];
      }

      const [reviews, total] = await Promise.all([
        prisma.review.findMany({
          where,
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                avatarUrl: true,
              },
            },
            votes: { where: { userId: viewerId }, select: { id: true } },
          },
          orderBy,
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.review.count({ where }),
      ]);

      // Get rating distribution
      const ratingDistribution = await prisma.review.groupBy({
        by: ['rating'],
        where: { productId, isApproved: true },
        _count: { rating: true },
      });

      // Format distribution
      const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      ratingDistribution.forEach((item) => {
        distribution[item.rating] = item._count.rating;
      });

      // Get product average
      const product = await prisma.product.findUnique({
        where: { id: productId },
        select: { averageRating: true, reviewCount: true },
      });

      res.json({
        success: true,
        data: {
          reviews: reviews.map((r) => ({
            id: r.id,
            rating: r.rating,
            title: r.title,
            comment: r.comment,
            isVerifiedPurchase: r.isVerifiedPurchase,
            createdAt: r.createdAt,
            sellerReply: r.sellerReply,
            sellerRepliedAt: r.sellerRepliedAt,
            helpfulCount: r.helpfulCount,
            votedHelpful: r.votes.length > 0,
            isMine: !!viewerId && r.userId === viewerId,
            user: {
              id: r.user.id,
              name: `${r.user.firstName} ${r.user.lastName.charAt(0)}.`,
              avatar: r.user.avatarUrl,
            },
          })),
          summary: {
            averageRating: product ? Number(product.averageRating) : 0,
            totalReviews: product?.reviewCount || 0,
            distribution,
          },
          pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit),
          },
        },
      });
    } catch (error: any) {
      console.error('Get reviews error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get reviews',
      });
    }
  }
);

// Submit a review for a product (auth required)
router.post(
  '/product/:productId',
  authMiddleware,
  validate(createReviewSchema),
  async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { productId } = req.params;
      const { rating, title, comment } = req.body;

      // Check product exists
      const product = await prisma.product.findUnique({
        where: { id: productId },
        select: { id: true, name: true },
      });

      if (!product) {
        return res.status(404).json({
          success: false,
          message: 'Product not found',
        });
      }

      // Check if user already reviewed this product
      const existingReview = await prisma.review.findUnique({
        where: {
          productId_userId: { productId, userId },
        },
      });

      if (existingReview) {
        return res.status(400).json({
          success: false,
          message: 'You have already reviewed this product',
        });
      }

      // Check if user has purchased this product (verified purchase)
      const hasPurchased = await prisma.orderItem.findFirst({
        where: {
          productId,
          // Delivered by its seller, even if another seller's part is still on the way
          sellerOrder: { status: 'DELIVERED' },
          order: { userId },
        },
      });

      // Create review
      const review = await prisma.review.create({
        data: {
          productId,
          userId,
          rating,
          title,
          comment,
          isVerifiedPurchase: !!hasPurchased,
          isApproved: true, // Auto-approve for now (could add moderation)
        },
      });

      // Update product average rating
      const stats = await prisma.review.aggregate({
        where: { productId, isApproved: true },
        _avg: { rating: true },
        _count: { rating: true },
      });

      await prisma.product.update({
        where: { id: productId },
        data: {
          averageRating: stats._avg.rating || 0,
          reviewCount: stats._count.rating,
        },
      });

      res.status(201).json({
        success: true,
        message: 'Review submitted successfully',
        data: {
          id: review.id,
          rating: review.rating,
          title: review.title,
          comment: review.comment,
          isVerifiedPurchase: review.isVerifiedPurchase,
          createdAt: review.createdAt,
        },
      });
    } catch (error: any) {
      console.error('Create review error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to submit review',
      });
    }
  }
);

// Update own review
router.put(
  '/:reviewId',
  authMiddleware,
  validate(updateReviewSchema),
  async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { reviewId } = req.params;
      const { rating, title, comment } = req.body;

      const review = await prisma.review.findFirst({
        where: { id: reviewId, userId },
      });

      if (!review) {
        return res.status(404).json({
          success: false,
          message: 'Review not found',
        });
      }

      const updatedReview = await prisma.review.update({
        where: { id: reviewId },
        data: {
          ...(rating !== undefined && { rating }),
          ...(title !== undefined && { title }),
          ...(comment !== undefined && { comment }),
        },
      });

      // Update product average if rating changed
      if (rating !== undefined && rating !== review.rating) {
        const stats = await prisma.review.aggregate({
          where: { productId: review.productId, isApproved: true },
          _avg: { rating: true },
        });

        await prisma.product.update({
          where: { id: review.productId },
          data: { averageRating: stats._avg.rating || 0 },
        });
      }

      res.json({
        success: true,
        message: 'Review updated successfully',
        data: updatedReview,
      });
    } catch (error: any) {
      console.error('Update review error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to update review',
      });
    }
  }
);

// Delete own review
router.delete(
  '/:reviewId',
  authMiddleware,
  async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { reviewId } = req.params;

      const review = await prisma.review.findFirst({
        where: { id: reviewId, userId },
      });

      if (!review) {
        return res.status(404).json({
          success: false,
          message: 'Review not found',
        });
      }

      await prisma.review.delete({
        where: { id: reviewId },
      });

      // Update product stats
      const stats = await prisma.review.aggregate({
        where: { productId: review.productId, isApproved: true },
        _avg: { rating: true },
        _count: { rating: true },
      });

      await prisma.product.update({
        where: { id: review.productId },
        data: {
          averageRating: stats._avg.rating || 0,
          reviewCount: stats._count.rating,
        },
      });

      res.json({
        success: true,
        message: 'Review deleted successfully',
      });
    } catch (error: any) {
      console.error('Delete review error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to delete review',
      });
    }
  }
);

// Get user's own reviews
router.get('/my-reviews', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 10, 50);

    const [reviews, total] = await Promise.all([
      prisma.review.findMany({
        where: { userId },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              images: {
                where: { isPrimary: true },
                take: 1,
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.review.count({ where: { userId } }),
    ]);

    res.json({
      success: true,
      data: {
        reviews: reviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          title: r.title,
          comment: r.comment,
          isVerifiedPurchase: r.isVerifiedPurchase,
          createdAt: r.createdAt,
          sellerReply: r.sellerReply,
          product: {
            id: r.product.id,
            name: r.product.name,
            slug: r.product.slug,
            image: r.product.images[0]?.url || null,
          },
        })),
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error: any) {
    console.error('Get my reviews error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get reviews',
    });
  }
});

// ==================== HELPFUL VOTES & SELLER REPLIES ====================

// Mark a review as helpful, or take the mark back
router.post('/:reviewId/helpful', authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { reviewId } = req.params;
    const review = await prisma.review.findFirst({ where: { id: reviewId, isApproved: true }, select: { userId: true } });
    if (!review) throw new ApiError(404, 'Review not found');
    if (review.userId === userId) throw new ApiError(400, "You can't vote on your own review.");

    const data = await prisma.$transaction(async (tx) => {
      const removed = await tx.reviewVote.deleteMany({ where: { reviewId, userId } });
      if (removed.count === 0) await tx.reviewVote.create({ data: { reviewId, userId } });
      const { helpfulCount } = await tx.review.update({
        where: { id: reviewId },
        data: { helpfulCount: removed.count === 0 ? { increment: 1 } : { decrement: 1 } },
        select: { helpfulCount: true },
      });
      return { helpfulCount, votedHelpful: removed.count === 0 };
    });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

// Reviews of the signed-in seller's products
router.get('/my-products', authMiddleware, requireSeller, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sellerId = req.user!.sellerProfile?.id;
    if (!sellerId) throw new ApiError(403, 'Seller profile not found');
    const { page, limit } = queryPage(req);
    const where = {
      isApproved: true,
      product: { sellerId },
      ...(req.query.unanswered === 'true' ? { sellerReply: null } : {}),
    };
    const [reviews, total] = await Promise.all([
      prisma.review.findMany({
        where,
        select: {
          id: true, rating: true, title: true, comment: true, isVerifiedPurchase: true,
          sellerReply: true, sellerRepliedAt: true, createdAt: true,
          user: { select: { firstName: true } },
          product: { select: { name: true, slug: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.review.count({ where }),
    ]);
    res.json({ success: true, data: { reviews, pagination: { page, limit, total, pages: Math.ceil(total / limit) } } });
  } catch (error) {
    next(error);
  }
});

// The seller answers a review of their product in public (or edits the answer)
router.put(
  '/:reviewId/reply',
  authMiddleware,
  requireSeller,
  validate(replySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sellerId = req.user!.sellerProfile?.id;
      if (!sellerId) throw new ApiError(403, 'Seller profile not found');
      const review = await prisma.review.findFirst({
        where: { id: req.params.reviewId, product: { sellerId } },
        select: { userId: true, sellerReply: true, product: { select: { name: true, slug: true } } },
      });
      if (!review) throw new ApiError(404, 'Review not found');

      await prisma.review.update({
        where: { id: req.params.reviewId },
        data: { sellerReply: req.body.reply, sellerRepliedAt: new Date() },
      });
      if (!review.sellerReply) {
        await prisma.notification.create({
          data: {
            userId: review.userId,
            type: 'SYSTEM',
            title: `The seller replied to your review of ${review.product.name}`,
            message: String(req.body.reply).slice(0, 200),
            linkUrl: `/product/${review.product.slug}`,
          },
        });
      }
      res.json({ success: true, message: 'Reply published', data: null });
    } catch (error) {
      next(error);
    }
  }
);

// ==================== SELLER REVIEWS ====================

// Get reviews for a seller
router.get(
  '/seller/:sellerId',
  async (req: Request, res: Response) => {
    try {
      const { sellerId } = req.params;
      const page = parseInt(req.query.page as string) || 1;
      const limit = Math.min(parseInt(req.query.limit as string) || 10, 50);

      const [reviews, total, stats] = await Promise.all([
        prisma.sellerReview.findMany({
          where: { sellerId },
          include: {
            user: {
              select: { id: true, firstName: true, lastName: true, avatarUrl: true },
            },
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.sellerReview.count({ where: { sellerId } }),
        prisma.sellerReview.aggregate({
          where: { sellerId },
          _avg: { rating: true },
        }),
      ]);

      res.json({
        success: true,
        data: {
          reviews: reviews.map((r) => ({
            id: r.id,
            rating: r.rating,
            comment: r.comment,
            createdAt: r.createdAt,
            user: {
              id: r.user.id,
              name: `${r.user.firstName} ${r.user.lastName.charAt(0)}.`,
              avatar: r.user.avatarUrl,
            },
          })),
          summary: {
            averageRating: stats._avg.rating || 0,
            totalReviews: total,
          },
          pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        },
      });
    } catch (error: any) {
      console.error('Get seller reviews error:', error);
      res.status(500).json({ success: false, message: 'Failed to get seller reviews' });
    }
  }
);

// Submit a review for a seller (auth required)
router.post(
  '/seller/:sellerId',
  authMiddleware,
  validate(createSellerReviewSchema),
  async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { sellerId } = req.params;
      const { rating, comment } = req.body;

      // Check seller exists
      const seller = await prisma.sellerProfile.findUnique({
        where: { id: sellerId },
        select: { id: true },
      });

      if (!seller) {
        return res.status(404).json({ success: false, message: 'Seller not found' });
      }

      // Check if user already reviewed this seller
      const existingReview = await prisma.sellerReview.findFirst({
        where: { sellerId, userId },
      });

      if (existingReview) {
        return res.status(400).json({ success: false, message: 'You have already reviewed this seller' });
      }

      // Check if user has purchased from this seller
      const hasPurchased = await prisma.sellerOrder.findFirst({
        where: {
          sellerId,
          status: 'DELIVERED',
          order: { userId },
        },
      });

      if (!hasPurchased) {
        return res.status(403).json({ success: false, message: 'You can only review sellers you have purchased from and received the order.' });
      }

      const review = await prisma.sellerReview.create({
        data: { sellerId, userId, rating, comment },
      });

      res.status(201).json({
        success: true,
        message: 'Seller review submitted successfully',
        data: review,
      });
    } catch (error: any) {
      console.error('Create seller review error:', error);
      res.status(500).json({ success: false, message: 'Failed to submit seller review' });
    }
  }
);

export default router;

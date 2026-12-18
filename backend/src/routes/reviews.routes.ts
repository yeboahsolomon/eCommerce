import { Router } from 'express';
import { publicCache } from '../middleware/http-cache.middleware.js';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { authMiddleware, optionalAuth, requireSeller } from '../middleware/auth.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { MAX_REVIEW_PHOTOS, SORTS, pageInfo, reviewService } from '../services/review.service.js';
import { asyncHandler } from '../utils/async-handler.js';
import { queryInt, queryOneOf, queryPage } from '../utils/query-params.js';

const router = Router();

// ==================== VALIDATION ====================

const rating = z.number().int().min(1, 'Choose a star rating').max(5);

/** Optional text: empty or null means none; otherwise it has to say something. */
const optionalText = (min: number, max: number, name: string) =>
  z.string().trim().max(max, `${name} can be at most ${max} characters`)
    .refine((text) => text === '' || text.length >= min, `${name} needs at least ${min} characters`)
    .nullish();

const reviewSchema = z.object({
  rating,
  title: optionalText(3, 100, 'The title'),
  comment: optionalText(10, 1000, 'The review'),
  images: z.array(z.string().url().max(500)).max(MAX_REVIEW_PHOTOS, `Add up to ${MAX_REVIEW_PHOTOS} photos`).optional(),
});

const storeReviewSchema = z.object({ rating, comment: optionalText(5, 1000, 'The comment') });

const replySchema = z.object({ reply: z.string().trim().min(2, 'Write a reply').max(1000) });

const reportSchema = z.object({
  reason: z.string().trim().min(2).max(100),
  description: z.string().trim().max(2000).optional(),
});

// ==================== PRODUCT REVIEWS ====================

router.get('/product/:productId', publicCache(60, { personal: true }), optionalAuth, asyncHandler(async (req, res) => {
  const data = await reviewService.listForProduct(req.params.productId, req.user?.id, {
    ...queryPage(req, { limit: 10, maxLimit: 50 }),
    sort: queryOneOf(req.query.sort, Object.keys(SORTS) as (keyof typeof SORTS)[]) ?? 'recent',
    rating: queryInt(req.query.rating, 0, 5) || undefined,
    withPhotos: req.query.photos === 'true',
  });
  res.json({ success: true, data });
}));

router.post('/product/:productId', authMiddleware, validate(reviewSchema), asyncHandler(async (req, res) => {
  const data = await reviewService.create(req.user!.id, req.params.productId, req.body);
  res.status(201).json({ success: true, message: 'Review submitted successfully', data });
}));

router.put('/:reviewId', authMiddleware, validate(reviewSchema), asyncHandler(async (req, res) => {
  await reviewService.update(req.user!.id, req.params.reviewId, req.body);
  res.json({ success: true, message: 'Review updated successfully', data: null });
}));

router.delete('/:reviewId', authMiddleware, asyncHandler(async (req, res) => {
  await reviewService.remove(req.user!.id, req.params.reviewId);
  res.json({ success: true, message: 'Review deleted successfully', data: null });
}));

// ==================== THE CUSTOMER'S OWN REVIEWS ====================

router.get('/my-reviews', authMiddleware, asyncHandler(async (req, res) => {
  const where = { userId: req.user!.id };
  const { page, limit } = queryPage(req, { limit: 10, maxLimit: 50 });
  const [reviews, total] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
        product: {
          select: {
            id: true, name: true, slug: true,
            images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { url: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.review.count({ where }),
  ]);
  res.json({
    success: true,
    data: {
      reviews: reviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        images: r.images,
        isVerifiedPurchase: r.isVerifiedPurchase,
        hidden: !r.isApproved,
        createdAt: r.createdAt,
        sellerReply: r.sellerReply,
        product: { id: r.product.id, name: r.product.name, slug: r.product.slug, image: r.product.images[0]?.url ?? null },
      })),
      pagination: pageInfo(page, limit, total),
    },
  });
}));

/** Products waiting for a review, and the stores this customer has rated. */
router.get('/my-overview', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const [waiting, stores] = await Promise.all([
    reviewService.waiting(userId),
    prisma.sellerReview.findMany({
      where: { userId },
      select: {
        sellerId: true, rating: true, comment: true, isApproved: true, createdAt: true,
        seller: { select: { businessName: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ]);
  res.json({ success: true, data: { waiting, stores: stores.map(({ isApproved, ...s }) => ({ ...s, hidden: !isApproved })) } });
}));

router.get('/order/:orderId', authMiddleware, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await reviewService.forOrder(req.user!.id, req.params.orderId) });
}));

// ==================== HELPFUL VOTES, REPORTS & SELLER REPLIES ====================

// Mark a review as helpful, or take the mark back
router.post('/:reviewId/helpful', authMiddleware, asyncHandler(async (req, res) => {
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
}));

router.post('/:reviewId/report', authMiddleware, validate(reportSchema), asyncHandler(async (req, res) => {
  await reviewService.report(req.user!.id, req.params.reviewId, req.body);
  res.status(201).json({ success: true, message: 'Thank you. Our team will check this review.', data: null });
}));

// Reviews of the signed-in seller's products
router.get('/my-products', authMiddleware, requireSeller, asyncHandler(async (req, res) => {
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
        id: true, rating: true, title: true, comment: true, images: true, isVerifiedPurchase: true,
        sellerReply: true, sellerRepliedAt: true, createdAt: true,
        user: { select: { firstName: true } },
        product: { select: { name: true, slug: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.review.count({ where }),
  ]);
  res.json({ success: true, data: { reviews, pagination: pageInfo(page, limit, total) } });
}));

// The seller answers a review of their product in public (or edits the answer)
router.put('/:reviewId/reply', authMiddleware, requireSeller, validate(replySchema), asyncHandler(async (req, res) => {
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
        linkUrl: `/product/${review.product.slug}#reviews`,
      },
    });
  }
  res.json({ success: true, message: 'Reply published', data: null });
}));

// ==================== STORE RATINGS ====================

router.get('/seller/:sellerId', publicCache(300), asyncHandler(async (req, res) => {
  const data = await reviewService.listForStore(req.params.sellerId, queryPage(req, { limit: 10, maxLimit: 50 }));
  res.json({ success: true, data });
}));

router.post('/seller/:sellerId', authMiddleware, validate(storeReviewSchema), asyncHandler(async (req, res) => {
  const data = await reviewService.createForStore(req.user!.id, req.params.sellerId, req.body);
  res.status(201).json({ success: true, message: 'Seller review submitted successfully', data });
}));

/** The customer's own rating of this store. */
router.put('/seller/:sellerId', authMiddleware, validate(storeReviewSchema), asyncHandler(async (req, res) => {
  await reviewService.updateForStore(req.user!.id, req.params.sellerId, req.body);
  res.json({ success: true, message: 'Rating updated', data: null });
}));

router.delete('/seller/:sellerId', authMiddleware, asyncHandler(async (req, res) => {
  await reviewService.removeForStore(req.user!.id, req.params.sellerId);
  res.json({ success: true, message: 'Rating deleted', data: null });
}));

export default router;

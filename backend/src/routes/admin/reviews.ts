import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { logAction } from '../../middleware/adminLogger.js';
import { ApiError } from '../../middleware/error.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { clearProductCaches } from '../../services/product.service.js';
import { pageInfo, refreshProductRating } from '../../services/review.service.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { queryInt, queryOneOf, queryPage, queryText } from '../../utils/query-params.js';

// Moderation: hide reviews that break the rules, show them again, and settle
// reports. Nothing is rewritten, and hiding is always reversible.

const router = Router();

const visibilitySchema = z.object({ visible: z.boolean() });
const person = { select: { id: true, firstName: true, lastName: true } } as const;
const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();
const matches = (search: string) => ({ contains: search, mode: 'insensitive' as const });
const byPerson = (search: string) => ({ OR: [{ firstName: matches(search) }, { lastName: matches(search) }, { email: matches(search) }] });

const OPEN_REPORT = { resolvedAt: null };

/** Product reviews. */
router.get('/', asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req);
  const status = queryOneOf(req.query.status, ['reported', 'visible', 'hidden'] as const);
  const rating = queryInt(req.query.rating, 0, 5);
  const search = queryText(req.query.search);
  const where: Prisma.ReviewWhereInput = {
    ...(status === 'reported' && { reports: { some: OPEN_REPORT } }),
    ...(status === 'visible' && { isApproved: true }),
    ...(status === 'hidden' && { isApproved: false }),
    ...(rating && { rating }),
    ...(search && {
      OR: [{ title: matches(search) }, { comment: matches(search) }, { product: { name: matches(search) } }, { user: byPerson(search) }],
    }),
  };
  const [rows, total] = await Promise.all([
    prisma.review.findMany({
      where,
      include: {
        user: person,
        product: { select: { id: true, name: true, slug: true, seller: { select: { id: true, businessName: true } } } },
        reports: { where: OPEN_REPORT, include: { user: person }, orderBy: { createdAt: 'asc' }, take: 20 },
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
      reviews: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        images: r.images,
        sellerReply: r.sellerReply,
        visible: r.isApproved,
        createdAt: r.createdAt,
        customer: { id: r.user.id, name: fullName(r.user) },
        subject: { name: r.product.name, link: `/product/${r.product.slug}` },
        seller: r.product.seller && { id: r.product.seller.id, name: r.product.seller.businessName },
        reports: r.reports.map((x) => ({ reason: x.reason, description: x.description, by: fullName(x.user), date: x.createdAt })),
      })),
      pagination: pageInfo(page, limit, total),
    },
  });
}));

/** Store ratings. */
router.get('/stores', asyncHandler(async (req, res) => {
  const { page, limit } = queryPage(req);
  const status = queryOneOf(req.query.status, ['visible', 'hidden'] as const);
  const rating = queryInt(req.query.rating, 0, 5);
  const search = queryText(req.query.search);
  const where: Prisma.SellerReviewWhereInput = {
    ...(status && { isApproved: status === 'visible' }),
    ...(rating && { rating }),
    ...(search && { OR: [{ comment: matches(search) }, { seller: { businessName: matches(search) } }, { user: byPerson(search) }] }),
  };
  const [rows, total] = await Promise.all([
    prisma.sellerReview.findMany({
      where,
      include: { user: person, seller: { select: { id: true, businessName: true, slug: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.sellerReview.count({ where }),
  ]);
  res.json({
    success: true,
    data: {
      reviews: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        title: null,
        comment: r.comment,
        images: [],
        sellerReply: null,
        visible: r.isApproved,
        createdAt: r.createdAt,
        customer: { id: r.user.id, name: fullName(r.user) },
        subject: { name: r.seller.businessName, link: `/shop/${r.seller.slug}` },
        seller: null,
        reports: [],
      })),
      pagination: pageInfo(page, limit, total),
    },
  });
}));

/** Hide or show a store rating. */
router.put('/stores/:id/visibility', validate(visibilitySchema), asyncHandler(async (req, res) => {
  const { visible } = req.body as z.infer<typeof visibilitySchema>;
  const { count } = await prisma.sellerReview.updateMany({ where: { id: req.params.id }, data: { isApproved: visible } });
  if (count === 0) throw new ApiError(404, 'Rating not found');
  logAction(req, visible ? 'SHOW_STORE_RATING' : 'HIDE_STORE_RATING', 'seller_review', req.params.id);
  res.json({ success: true, data: null });
}));

/** Hide or show a product review. Either way its reports are settled. */
router.put('/:id/visibility', validate(visibilitySchema), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { visible } = req.body as z.infer<typeof visibilitySchema>;
  const review = await prisma.review.findUnique({
    where: { id },
    select: { isApproved: true, userId: true, productId: true, product: { select: { name: true } } },
  });
  if (!review) throw new ApiError(404, 'Review not found');

  const product = await prisma.$transaction(async (tx) => {
    const { count } = await tx.review.updateMany({ where: { id, isApproved: !visible }, data: { isApproved: visible } });
    await tx.reviewReport.updateMany({ where: { reviewId: id, ...OPEN_REPORT }, data: { resolvedAt: new Date() } });
    if (count > 0 && !visible) {
      await tx.notification.create({
        data: {
          userId: review.userId,
          type: 'SYSTEM',
          title: `Your review of ${review.product.name} was hidden`,
          message: 'Our team found that it breaks our review rules, so other shoppers no longer see it.',
          linkUrl: '/account/reviews',
        },
      });
    }
    return refreshProductRating(tx, review.productId);
  });
  await clearProductCaches(product);
  logAction(req, visible ? 'SHOW_REVIEW' : 'HIDE_REVIEW', 'review', id, { product: review.product.name });
  res.json({ success: true, data: null });
}));

/** Keep a reported review as it is. */
router.post('/:id/dismiss-reports', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { count } = await prisma.reviewReport.updateMany({ where: { reviewId: id, ...OPEN_REPORT }, data: { resolvedAt: new Date() } });
  if (count === 0) throw new ApiError(404, 'There are no open reports on this review.');
  logAction(req, 'DISMISS_REVIEW_REPORTS', 'review', id, { reports: count });
  res.json({ success: true, data: null });
}));

export default router;

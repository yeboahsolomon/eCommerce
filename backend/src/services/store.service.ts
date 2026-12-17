import type { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';
import { reviewService } from './review.service.js';

export const STORE_SORTS = ['popular', 'newest', 'name'] as const;
export type StoreSort = (typeof STORE_SORTS)[number];

const ORDER: Record<StoreSort, Prisma.SellerProfileOrderByWithRelationInput> = {
  popular: { followers: { _count: 'desc' } },
  newest: { createdAt: 'desc' },
  name: { businessName: 'asc' },
};

/** What anybody may see. Phone, ID, tax and payout details never belong here. */
const CARD = {
  id: true, businessName: true, slug: true, description: true, logoUrl: true, bannerUrl: true, ghanaRegion: true,
  isVerified: true, isPaused: true, createdAt: true,
  _count: { select: { products: { where: VISIBLE_PRODUCT }, followers: true } },
} satisfies Prisma.SellerProfileSelect;

const PUBLIC_PROFILE = {
  ...CARD, pauseMessage: true, website: true, instagram: true, facebook: true, twitter: true,
} satisfies Prisma.SellerProfileSelect;

const COUPON = {
  code: true, discountType: true, discountValue: true, minOrderInPesewas: true, maxDiscountInPesewas: true, expiresAt: true,
} satisfies Prisma.CouponSelect;

const DAY_MS = 24 * 60 * 60 * 1000;
const NOTIFY_BATCH = 500;

/** Coupons the seller chose to show, as long as they still work. */
async function shownCoupons(sellerId: string) {
  const now = new Date();
  const coupons = await prisma.coupon.findMany({
    where: {
      sellerId, showOnStore: true, isActive: true, startsAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { ...COUPON, usageLimit: true, usageCount: true },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return coupons
    .filter((c) => !c.usageLimit || c.usageCount < c.usageLimit)
    .slice(0, 6)
    .map(({ usageLimit: _limit, usageCount: _count, ...coupon }) => coupon);
}

async function openStore(slug: string) {
  const store = await prisma.sellerProfile.findUnique({ where: { slug, isActive: true }, select: { id: true, userId: true } });
  if (!store) throw new ApiError(404, 'Store not found.');
  return store;
}

/** The stores as shoppers see them. */
export const storeService = {
  async list({ page, limit, search, region, sort = 'popular', followerId }: {
    page: number; limit: number; search?: string; region?: string; sort?: StoreSort;
    /** Only the stores this shopper follows, including ones on a break */
    followerId?: string;
  }) {
    const where: Prisma.SellerProfileWhereInput = {
      isActive: true,
      ...(followerId ? { followers: { some: { userId: followerId } } } : { isPaused: false, products: { some: VISIBLE_PRODUCT } }),
      ...(region ? { ghanaRegion: region } : {}),
      ...(search
        ? { OR: [{ businessName: { contains: search, mode: 'insensitive' } }, { description: { contains: search, mode: 'insensitive' } }] }
        : {}),
    };
    const [stores, total] = await Promise.all([
      prisma.sellerProfile.findMany({ where, select: CARD, orderBy: [ORDER[sort], { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      prisma.sellerProfile.count({ where }),
    ]);
    const ratings = await prisma.sellerReview.groupBy({
      by: ['sellerId'],
      where: { sellerId: { in: stores.map((s) => s.id) }, isApproved: true },
      _avg: { rating: true },
      _count: { _all: true },
    });
    const ratingOf = new Map(ratings.map((r) => [r.sellerId, { averageRating: r._avg.rating ?? 0, totalReviews: r._count._all }]));
    return {
      stores: stores.map((s) => ({ ...s, rating: ratingOf.get(s.id) ?? { averageRating: 0, totalReviews: 0 } })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  },

  async bySlug(slug: string) {
    const store = await prisma.sellerProfile.findUnique({ where: { slug, isActive: true }, select: PUBLIC_PROFILE });
    if (!store) throw new ApiError(404, 'Store not found.');
    const [rating, coupons] = await Promise.all([
      reviewService.storeRating(store.id),
      // Nothing can be bought from a store on a break
      store.isPaused ? [] : shownCoupons(store.id),
    ]);
    return { ...store, rating, coupons };
  },

  async followStatus(userId: string, slug: string) {
    const store = await openStore(slug);
    const follow = await prisma.storeFollow.findUnique({ where: { userId_sellerId: { userId, sellerId: store.id } }, select: { id: true } });
    return { following: !!follow, isOwner: store.userId === userId };
  },

  async follow(userId: string, slug: string) {
    const store = await openStore(slug);
    if (store.userId === userId) throw new ApiError(403, "You can't follow your own store.");
    // skipDuplicates: a double click is not an error
    await prisma.storeFollow.createMany({ data: [{ userId, sellerId: store.id }], skipDuplicates: true });
  },

  async unfollow(userId: string, slug: string) {
    await prisma.storeFollow.deleteMany({ where: { userId, seller: { slug } } });
  },

  /** Tell followers about a new product: at most one notice a day from each store. */
  async tellFollowers(product: { name: string; slug: string; sellerId: string }) {
    const store = await prisma.sellerProfile.findUnique({
      where: { id: product.sellerId },
      select: { businessName: true, isActive: true, isPaused: true },
    });
    if (!store?.isActive || store.isPaused) return;

    const now = new Date();
    for (;;) {
      const followers = await prisma.storeFollow.findMany({
        where: { sellerId: product.sellerId, OR: [{ notifiedAt: null }, { notifiedAt: { lt: new Date(now.getTime() - DAY_MS) } }] },
        select: { id: true, userId: true },
        take: NOTIFY_BATCH,
      });
      if (!followers.length) return;
      await prisma.$transaction([
        prisma.storeFollow.updateMany({ where: { id: { in: followers.map((f) => f.id) } }, data: { notifiedAt: now } }),
        prisma.notification.createMany({
          data: followers.map(({ userId }) => ({
            userId,
            type: 'PROMOTION' as const,
            title: `New from ${store.businessName}`,
            message: `${product.name} was just added to the store.`,
            linkUrl: `/product/${product.slug}`,
          })),
        }),
      ]);
      if (followers.length < NOTIFY_BATCH) return;
    }
  },
};

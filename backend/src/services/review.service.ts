import { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { config } from '../config/env.js';
import { ApiError } from '../middleware/error.middleware.js';
import { clearProductCaches } from './product.service.js';

// Reviews of products and ratings of stores. Both are for customers who
// received what they ordered; `isApproved: false` means an admin hid it.

export const MAX_REVIEW_PHOTOS = 4;

export const SORTS = {
  recent: [{ createdAt: 'desc' }, { id: 'desc' }],
  helpful: [{ helpfulCount: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
  rating_high: [{ rating: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
  rating_low: [{ rating: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
} satisfies Record<string, Prisma.ReviewOrderByWithRelationInput[]>;

export interface ReviewInput {
  rating: number;
  title?: string | null;
  comment?: string | null;
  images?: string[];
}

const author = { select: { id: true, firstName: true, lastName: true, avatarUrl: true } } as const;

/** Shoppers see "Ama K.", never a full name. */
export const publicAuthor = (u: { id: string; firstName: string; lastName: string; avatarUrl: string | null }) => ({
  id: u.id,
  // What account deletion leaves behind (account.service.ts)
  name: u.firstName === 'Deleted' && u.lastName === 'User'
    ? 'Former customer'
    : `${u.firstName}${u.lastName ? ` ${u.lastName.charAt(0)}.` : ''}`,
  avatar: u.avatarUrl,
});

export const pageInfo = (page: number, limit: number, total: number) => ({ page, limit, total, pages: Math.ceil(total / limit) });

/** Where a customer's own review photos live; nobody else's files are accepted or deleted. */
const photoFolder = (userId: string) => {
  const base = (config.r2.publicUrl || '').replace(/\/+$/, '');
  return base && `${base}/reviews/${userId}/`;
};

function checkPhotos(userId: string, images: string[]) {
  const folder = photoFolder(userId);
  const own = (url: string) => !!folder && url.startsWith(folder) && /^[\w-]+\.webp$/.test(url.slice(folder.length));
  if (!images.every(own)) throw new ApiError(400, 'Please upload the photos again.');
}

/** Best effort: a photo left in storage isn't worth failing the customer's change. */
export async function deleteReviewPhotos(userId: string, images: string[]) {
  const folder = photoFolder(userId);
  const keys = images.filter((url) => folder && url.startsWith(folder)).map((url) => `reviews/${userId}/${url.slice(folder.length)}`);
  if (keys.length === 0) return;
  const { r2Service } = await import('./r2.service.js');
  const results = await Promise.allSettled(keys.map((key) => r2Service.deleteFile(key)));
  for (const result of results) if (result.status === 'rejected') console.error('[reviews] Could not delete a photo:', result.reason);
}

/** Recount a product's stars from its visible reviews. Run in the transaction that changed them. */
export async function refreshProductRating(tx: Prisma.TransactionClient, productId: string) {
  // One at a time, so two reviews saved together are both counted.
  await tx.$queryRaw`SELECT 1 FROM "Product" WHERE "id" = ${productId} FOR NO KEY UPDATE`;
  const stats = await tx.review.aggregate({
    where: { productId, isApproved: true },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return tx.product.update({
    where: { id: productId },
    data: { averageRating: stats._avg.rating ?? 0, reviewCount: stats._count.rating },
    select: { id: true, slug: true, sku: true },
  });
}

/** Bought it, and its seller delivered it (even if another seller's part is still on the way). */
const received = (userId: string) => ({ order: { userId }, sellerOrder: { status: 'DELIVERED' as const } });

const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

const textOrNull = (text: string | null | undefined) => text?.trim() || null;

export const reviewService = {
  async listForProduct(
    productId: string,
    viewerId: string | undefined,
    q: { page: number; limit: number; sort: keyof typeof SORTS; rating?: number; withPhotos?: boolean },
  ) {
    const visible = { productId, isApproved: true };
    const where: Prisma.ReviewWhereInput = {
      ...visible,
      ...(q.rating && { rating: q.rating }),
      ...(q.withPhotos && { images: { isEmpty: false } }),
    };
    const [reviews, total, byRating, withPhotos, product, mine, purchase] = await Promise.all([
      prisma.review.findMany({
        where,
        include: { user: author, votes: { where: { userId: viewerId ?? '' }, select: { id: true } } },
        orderBy: SORTS[q.sort],
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      prisma.review.count({ where }),
      prisma.review.groupBy({ by: ['rating'], where: visible, _count: { rating: true } }),
      prisma.review.count({ where: { ...visible, images: { isEmpty: false } } }),
      prisma.product.findUnique({ where: { id: productId }, select: { averageRating: true, seller: { select: { userId: true } } } }),
      viewerId
        ? prisma.review.findUnique({
            where: { productId_userId: { productId, userId: viewerId } },
            select: { id: true, rating: true, title: true, comment: true, images: true, isApproved: true },
          })
        : null,
      viewerId ? prisma.orderItem.findFirst({ where: { productId, ...received(viewerId) }, select: { id: true } }) : null,
    ]);

    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const row of byRating) distribution[row.rating] = row._count.rating;
    const isOwnProduct = !!viewerId && product?.seller?.userId === viewerId;
    const { isApproved, ...own } = mine ?? { isApproved: true };

    return {
      reviews: reviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        images: r.images,
        isVerifiedPurchase: r.isVerifiedPurchase,
        createdAt: r.createdAt,
        editedAt: r.editedAt,
        sellerReply: r.sellerReply,
        sellerRepliedAt: r.sellerRepliedAt,
        helpfulCount: r.helpfulCount,
        votedHelpful: r.votes.length > 0,
        isMine: !!viewerId && r.userId === viewerId,
        user: publicAuthor(r.user),
      })),
      summary: {
        averageRating: Number(product?.averageRating ?? 0),
        totalReviews: byRating.reduce((sum, row) => sum + row._count.rating, 0),
        withPhotos,
        distribution,
      },
      /** The viewer's own review, wherever it is in the list (or hidden) */
      mine: mine ? { ...own, hidden: !isApproved } : null,
      canReview: !mine && !!purchase && !isOwnProduct,
      isOwnProduct,
      pagination: pageInfo(q.page, q.limit, total),
    };
  },

  async create(userId: string, productId: string, input: ReviewInput) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { name: true, seller: { select: { userId: true } } },
    });
    if (!product) throw new ApiError(404, 'Product not found');
    if (product.seller?.userId === userId) throw new ApiError(403, "You can't review your own product.");
    if (!(await prisma.orderItem.findFirst({ where: { productId, ...received(userId) }, select: { id: true } }))) {
      throw new ApiError(403, 'You can review this product once you have bought and received it.');
    }
    checkPhotos(userId, input.images ?? []);

    try {
      const { review, changed } = await prisma.$transaction(async (tx) => {
        const review = await tx.review.create({
          data: {
            productId,
            userId,
            rating: input.rating,
            title: textOrNull(input.title),
            comment: textOrNull(input.comment),
            images: input.images ?? [],
            isVerifiedPurchase: true,
            isApproved: true,
          },
          select: { id: true },
        });
        if (product.seller) {
          await tx.notification.create({
            data: {
              userId: product.seller.userId,
              type: 'SYSTEM',
              title: `New ${input.rating}-star review of ${product.name}`,
              message: textOrNull(input.comment)?.slice(0, 200) ?? textOrNull(input.title) ?? 'The customer left a star rating.',
              linkUrl: '/seller/dashboard/reviews',
            },
          });
        }
        return { review, changed: await refreshProductRating(tx, productId) };
      });
      await clearProductCaches(changed);
      return review;
    } catch (error) {
      if (isDuplicate(error)) throw new ApiError(409, 'You have already reviewed this product. You can edit your review instead.');
      throw error;
    }
  },

  /** Saves the whole review: a title or text left out is removed. */
  async update(userId: string, reviewId: string, input: ReviewInput) {
    const review = await prisma.review.findFirst({ where: { id: reviewId, userId }, select: { productId: true, images: true } });
    if (!review) throw new ApiError(404, 'Review not found');
    const images = input.images ?? review.images;
    checkPhotos(userId, images.filter((url) => !review.images.includes(url)));

    const changed = await prisma.$transaction(async (tx) => {
      await tx.review.update({
        where: { id: reviewId },
        data: {
          rating: input.rating, title: textOrNull(input.title), comment: textOrNull(input.comment), images, editedAt: new Date(),
        },
      });
      return refreshProductRating(tx, review.productId);
    });
    await clearProductCaches(changed);
    await deleteReviewPhotos(userId, review.images.filter((url) => !images.includes(url)));
  },

  async remove(userId: string, reviewId: string) {
    const review = await prisma.review.findFirst({ where: { id: reviewId, userId }, select: { productId: true, images: true } });
    if (!review) throw new ApiError(404, 'Review not found');
    const changed = await prisma.$transaction(async (tx) => {
      await tx.review.delete({ where: { id: reviewId } });
      return refreshProductRating(tx, review.productId);
    });
    await clearProductCaches(changed);
    await deleteReviewPhotos(userId, review.images);
  },

  async report(userId: string, reviewId: string, input: { reason: string; description?: string }) {
    const review = await prisma.review.findFirst({ where: { id: reviewId, isApproved: true }, select: { userId: true } });
    if (!review) throw new ApiError(404, 'Review not found');
    if (review.userId === userId) throw new ApiError(400, "You can't report your own review.");
    try {
      await prisma.reviewReport.create({
        data: { reviewId, userId, reason: input.reason, description: input.description || null },
      });
    } catch (error) {
      if (isDuplicate(error)) throw new ApiError(409, 'You have already reported this review.');
      throw error;
    }
  },

  /** Received products the customer hasn't reviewed yet, for "My Reviews". */
  async waiting(userId: string) {
    const products = await prisma.product.findMany({
      where: {
        isActive: true,
        orderItems: { some: received(userId) },
        reviews: { none: { userId } },
        NOT: { seller: { userId } },
      },
      select: { id: true, name: true, slug: true, images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { url: true } } },
      orderBy: { name: 'asc' },
      take: 20,
    });
    return products.map(({ images, ...p }) => ({ ...p, image: images[0]?.url ?? null }));
  },

  /** What the customer already wrote about the products and stores of one order. */
  async forOrder(userId: string, orderId: string) {
    const order = await prisma.order.findFirst({
      where: { id: orderId, userId },
      select: { items: { select: { productId: true } }, sellerOrders: { select: { sellerId: true } } },
    });
    if (!order) throw new ApiError(404, 'Order not found');
    const [products, stores] = await Promise.all([
      prisma.review.findMany({
        where: { userId, productId: { in: order.items.map((i) => i.productId) } },
        select: { id: true, productId: true, rating: true, title: true, comment: true, images: true },
      }),
      prisma.sellerReview.findMany({
        where: { userId, sellerId: { in: order.sellerOrders.map((s) => s.sellerId).filter((id): id is string => !!id) } },
        select: { sellerId: true, rating: true, comment: true },
      }),
    ]);
    return { products, stores };
  },

  // ── Stores ────────────────────────────────────────────────

  async storeRating(sellerId: string) {
    const stats = await prisma.sellerReview.aggregate({
      where: { sellerId, isApproved: true },
      _avg: { rating: true },
      _count: { rating: true },
    });
    return { averageRating: stats._avg.rating ?? 0, totalReviews: stats._count.rating };
  },

  async listForStore(sellerId: string, { page, limit }: { page: number; limit: number }) {
    const [reviews, summary] = await Promise.all([
      prisma.sellerReview.findMany({
        where: { sellerId, isApproved: true },
        include: { user: author },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.storeRating(sellerId),
    ]);
    return {
      reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, createdAt: r.createdAt, user: publicAuthor(r.user) })),
      summary,
      pagination: pageInfo(page, limit, summary.totalReviews),
    };
  },

  async createForStore(userId: string, sellerId: string, input: ReviewInput) {
    const seller = await prisma.sellerProfile.findUnique({ where: { id: sellerId }, select: { userId: true } });
    if (!seller) throw new ApiError(404, 'Seller not found');
    if (seller.userId === userId) throw new ApiError(403, "You can't rate your own store.");
    if (!(await prisma.sellerOrder.findFirst({ where: { sellerId, status: 'DELIVERED', order: { userId } }, select: { id: true } }))) {
      throw new ApiError(403, 'You can rate this seller once you have received an order from them.');
    }
    const already = () => new ApiError(409, 'You have already rated this seller. You can edit your rating instead.');
    if (await prisma.sellerReview.findFirst({ where: { sellerId, userId }, select: { id: true } })) throw already();
    try {
      // The id is made from the pair, so a double click can't save two ratings.
      return await prisma.sellerReview.create({
        data: { id: `${sellerId}-${userId}`, sellerId, userId, rating: input.rating, comment: textOrNull(input.comment) },
        select: { id: true },
      });
    } catch (error) {
      if (isDuplicate(error)) throw already();
      throw error;
    }
  },

  async updateForStore(userId: string, sellerId: string, input: ReviewInput) {
    const { count } = await prisma.sellerReview.updateMany({
      where: { sellerId, userId },
      data: { rating: input.rating, comment: textOrNull(input.comment) },
    });
    if (count === 0) throw new ApiError(404, 'Rating not found');
  },

  async removeForStore(userId: string, sellerId: string) {
    const { count } = await prisma.sellerReview.deleteMany({ where: { sellerId, userId } });
    if (count === 0) throw new ApiError(404, 'Rating not found');
  },
};

import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { invalidateCategoryCache, invalidateProductCache, invalidateSearchCache } from '../middleware/cache.middleware.js';
import { generateSecureToken, hashPassword } from '../utils/helpers.js';
import { redisService } from './redis.service.js';
import { RETURN_WINDOW_DAYS } from './return.service.js';

// Sample data is the demo catalogue the store opens with. Every row of it has
// isSample = true: categories, the users who own the sample stores, products
// and coupons. It is loaded into a database once, and the super admin can
// remove it from the settings page.

// ==================== THE SNAPSHOT (prisma/sample-data.json) ====================

const CATEGORY = { id: true, name: true, slug: true, description: true, image: true, parentId: true, sortOrder: true, isActive: true } as const;

/** No email, phone, ID document or payment details: the file is kept in git. */
const STORE = {
  id: true, businessName: true, slug: true, description: true, logoUrl: true, bannerUrl: true,
  businessAddress: true, ghanaRegion: true, isVerified: true, verifiedAt: true, commissionRate: true, createdAt: true,
} as const;

const IMAGE = { id: true, productId: true, url: true, altText: true, sortOrder: true, isPrimary: true } as const;

const VARIANT = {
  id: true, productId: true, name: true, sku: true, priceInPesewas: true, comparePriceInPesewas: true,
  stockQuantity: true, lowStockThreshold: true, weightInGrams: true, options: true,
} as const;

const PRODUCT = {
  id: true, name: true, slug: true, description: true, priceInPesewas: true, comparePriceInPesewas: true,
  stockQuantity: true, lowStockThreshold: true, trackInventory: true, allowBackorder: true, sku: true, barcode: true,
  categoryId: true, sellerId: true, metaTitle: true, metaDescription: true, isActive: true, isFeatured: true,
  views: true, salesCount: true, weightInGrams: true, deliveryFeeInPesewas: true, hasVariants: true, createdAt: true,
} as const;

const COUPON = {
  id: true, code: true, sellerId: true, discountType: true, discountValue: true, minOrderInPesewas: true,
  maxDiscountInPesewas: true, usageLimit: true, paidByPlatform: true, startsAt: true, expiresAt: true, isActive: true,
} as const;

const byId = { orderBy: { id: 'asc' } } as const;

/** Read every sample row, ready to be saved as the snapshot. */
export async function readSampleData() {
  const where = { isSample: true };
  const [categories, stores, products, images, variants, coupons] = await Promise.all([
    prisma.category.findMany({ where, select: CATEGORY, ...byId }),
    prisma.sellerProfile.findMany({ where: { user: where }, select: STORE, ...byId }),
    prisma.product.findMany({ where, select: PRODUCT, ...byId }),
    prisma.productImage.findMany({ where: { product: where }, select: IMAGE, ...byId }),
    prisma.productVariant.findMany({ where: { product: where }, select: VARIANT, ...byId }),
    prisma.coupon.findMany({ where, select: COUPON, ...byId }),
  ]);
  return { categories, stores, products, images, variants, coupons };
}

export type SampleData = Awaited<ReturnType<typeof readSampleData>>;

/** Mark everything in this catalogue as sample data. Only for a development database. */
export async function markAllAsSample() {
  const data = { isSample: true };
  await prisma.$transaction([
    prisma.category.updateMany({ data }),
    prisma.user.updateMany({ where: { sellerProfile: { isNot: null } }, data }),
    prisma.product.updateMany({ data }),
    prisma.coupon.updateMany({ data }),
    rememberLoaded(prisma),
  ]);
}

/** From now on deploys leave the sample data alone, also after it was removed. */
const rememberLoaded = (db: Pick<typeof prisma, 'platformSettings'>) => {
  const data = { sampleDataLoadedAt: new Date() };
  return db.platformSettings.upsert({ where: { id: 'global' }, update: data, create: { id: 'global', ...data } });
};

const newOnly = <T extends { id: string }>(rows: T[], taken: (row: T) => boolean) => rows.filter((row) => !taken(row));

/**
 * Put the snapshot into this database, once. Later calls do nothing, so
 * products that were edited or removed since stay that way. It only ever adds
 * rows: whatever already has the same name in the database is left as it is.
 */
export async function loadSampleData(
  data: SampleData,
  { force = false, sellerPassword }: { force?: boolean; sellerPassword?: string } = {},
): Promise<{ loaded: false } | { loaded: true; stores: number; products: number; categories: number; coupons: number }> {
  // Without a password set for them, nobody can sign in to the sample stores.
  const password = sellerPassword ? await hashPassword(sellerPassword) : generateSecureToken().hash;

  return prisma.$transaction(async (tx) => {
    // Two servers starting at once must not both load it.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7262001)`;
    const settings = await tx.platformSettings.findUnique({ where: { id: 'global' }, select: { sampleDataLoadedAt: true } });
    if (settings?.sampleDataLoadedAt && !force) return { loaded: false as const };

    // Categories: products go into an existing category of the same name.
    const existing = await tx.category.findMany({ select: { id: true, name: true, slug: true } });
    const categoryIds = new Map<string, string>();
    for (const c of data.categories) {
      const match = existing.find((e) => e.slug === c.slug || e.name === c.name);
      categoryIds.set(c.id, match?.id ?? c.id);
    }
    const categories = newOnly(data.categories, (c) => categoryIds.get(c.id) !== c.id || existing.some((e) => e.id === c.id));
    await tx.category.createMany({ data: categories.map((c) => ({ ...c, parentId: null, isSample: true })) });
    for (const c of categories) {
      if (c.parentId) await tx.category.update({ where: { id: c.id }, data: { parentId: categoryIds.get(c.parentId) ?? null } });
    }

    const knownStores = await tx.sellerProfile.findMany({
      where: { OR: [{ id: { in: data.stores.map((s) => s.id) } }, { slug: { in: data.stores.map((s) => s.slug) } }] },
      select: { id: true, slug: true, user: { select: { isSample: true } } },
    });
    const stores = newOnly(data.stores, (s) => knownStores.some((k) => k.id === s.id || k.slug === s.slug));
    for (const { verifiedAt, createdAt, ...store } of stores) {
      await tx.user.create({
        data: {
          // .invalid never exists, so no real person can get this store's mail (see email.service).
          email: `${store.slug}@sample.invalid`,
          password, firstName: store.businessName, lastName: '', role: 'SELLER', emailVerified: true, isSample: true,
          sellerProfile: { create: { ...store, verifiedAt, createdAt, businessPhone: '', wallet: { create: {} } } },
        },
      });
    }
    // A real seller may have taken a sample store's name; never add products to theirs.
    const storeIds = new Set([...stores, ...knownStores.filter((k) => k.user.isSample)].map((s) => s.id));

    const slugs = await tx.product.findMany({
      where: { OR: [{ id: { in: data.products.map((p) => p.id) } }, { slug: { in: data.products.map((p) => p.slug) } }] },
      select: { id: true, slug: true },
    });
    const products = newOnly(data.products, (p) =>
      slugs.some((s) => s.id === p.id || s.slug === p.slug) || (p.sellerId !== null && !storeIds.has(p.sellerId)));
    const added = new Set(products.map((p) => p.id));
    await tx.product.createMany({
      data: products.map((p) => ({ ...p, categoryId: categoryIds.get(p.categoryId) ?? p.categoryId, isSample: true })),
    });
    await tx.productImage.createMany({ data: data.images.filter((i) => added.has(i.productId)) });
    await tx.productVariant.createMany({
      data: data.variants.filter((v) => added.has(v.productId)).map((v) => ({ ...v, options: v.options ?? Prisma.DbNull })),
    });

    const codes = await tx.coupon.findMany({ where: { code: { in: data.coupons.map((c) => c.code) } }, select: { code: true } });
    const coupons = newOnly(data.coupons, (c) =>
      codes.some((k) => k.code === c.code) || (c.sellerId !== null && !storeIds.has(c.sellerId)));
    await tx.coupon.createMany({ data: coupons.map((c) => ({ ...c, isSample: true })) });

    await rememberLoaded(tx as unknown as typeof prisma);
    return { loaded: true as const, stores: stores.length, products: products.length, categories: categories.length, coupons: coupons.length };
  }, { timeout: 120_000, maxWait: 30_000 });
}

// ==================== REMOVING IT ====================

type Db = Pick<typeof prisma, 'sellerOrder' | 'order' | 'returnRequest' | 'dispute' | 'payout'>;

const sampleStore = { user: { isSample: true } } as const;
/** Anything a sample store lists is sample data too, also when it was added later. */
const sampleProduct = { OR: [{ isSample: true }, { seller: sampleStore }] } satisfies Prisma.ProductWhereInput;
const sampleCoupon = { OR: [{ isSample: true }, { seller: sampleStore }] } satisfies Prisma.CouponWhereInput;

/** Customers can have bought sample products for real. Those have to be settled first. */
async function removalBlockers(db: Db): Promise<string[]> {
  const sold = { OR: [{ seller: sampleStore }, { items: { some: { product: sampleProduct } } }] } satisfies Prisma.SellerOrderWhereInput;
  const returnableSince = new Date(Date.now() - RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const [open, returnable, returns, disputes, payouts, ownOrders] = await Promise.all([
    db.sellerOrder.count({ where: { ...sold, status: { in: ['PENDING', 'PROCESSING', 'SHIPPED'] } } }),
    db.sellerOrder.count({ where: { ...sold, status: 'DELIVERED', deliveredAt: { gt: returnableSince } } }),
    db.returnRequest.count({ where: { sellerOrder: sold, status: { in: ['REQUESTED', 'APPROVED'] } } }),
    db.dispute.count({ where: { seller: sampleStore, status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
    db.payout.count({ where: { seller: sampleStore, status: { in: ['PENDING', 'PROCESSING'] } } }),
    db.order.count({ where: { user: { isSample: true }, status: { notIn: ['DELIVERED', 'CANCELLED', 'REFUNDED', 'FAILED'] } } }),
  ]);
  return [
    open && `Orders with sample products still to deliver or cancel: ${open}.`,
    returnable && `Orders with sample products that customers can still return (${RETURN_WINDOW_DAYS} days after delivery): ${returnable}.`,
    returns && `Open returns of sample products: ${returns}.`,
    disputes && `Open disputes with sample stores: ${disputes}.`,
    payouts && `Payouts to sample stores still on the way: ${payouts}.`,
    ownOrders && `Unfinished orders placed by sample accounts: ${ownOrders}.`,
  ].filter((line): line is string => !!line);
}

/** What removing the sample data would do. */
export async function sampleDataStatus() {
  const [products, soldProducts, stores, coupons, categories, blockers] = await Promise.all([
    prisma.product.count({ where: sampleProduct }),
    prisma.product.count({ where: { AND: [sampleProduct, { orderItems: { some: {} } }] } }),
    prisma.sellerProfile.findMany({ where: sampleStore, select: { businessName: true, isActive: true }, orderBy: { createdAt: 'asc' } }),
    prisma.coupon.count({ where: sampleCoupon }),
    prisma.category.count({ where: { isSample: true } }),
    removalBlockers(prisma),
  ]);
  return { products, soldProducts, stores, coupons, categories, blockers };
}

/**
 * Delete the sample data for good. Products that customers really bought, and
 * the stores that sold them, have to stay for the order history; those are
 * closed and hidden instead.
 */
export async function removeSampleData({ categories: withCategories }: { categories: boolean }) {
  const result = await prisma.$transaction(async (tx) => {
    const blockers = await removalBlockers(tx as unknown as Db);
    if (blockers.length > 0) throw new ApiError(409, `The sample data can't be removed yet. ${blockers.join(' ')}`);

    const products = await tx.product.findMany({ where: sampleProduct, select: { id: true, _count: { select: { orderItems: true } } } });
    const sold = products.filter((p) => p._count.orderItems > 0).map((p) => p.id);
    const unsold = products.filter((p) => p._count.orderItems === 0).map((p) => p.id);

    await tx.flaggedProduct.deleteMany({ where: { productId: { in: unsold } } });
    await tx.inventoryLog.deleteMany({ where: { productId: { in: unsold } } });
    await tx.product.deleteMany({ where: { id: { in: unsold } } });
    await tx.cartItem.deleteMany({ where: { productId: { in: sold } } });
    await tx.product.updateMany({ where: { id: { in: sold } }, data: { isActive: false, hiddenByAdmin: true, isFeatured: false } });

    const coupons = await tx.coupon.deleteMany({ where: sampleCoupon });

    const users = await tx.user.deleteMany({
      where: {
        isSample: true,
        orders: { none: {} },
        disputes: { none: {} },
        OR: [
          { sellerProfile: null },
          { sellerProfile: { sellerOrders: { none: {} }, payouts: { none: {} }, disputes: { none: {} }, products: { none: {} } } },
        ],
      },
    });
    const kept = await tx.user.findMany({ where: { isSample: true }, select: { id: true } });
    const keptIds = { in: kept.map((u) => u.id) };
    await tx.refreshToken.deleteMany({ where: { userId: keptIds } });
    await tx.sellerProfile.updateMany({ where: { userId: keptIds }, data: { isActive: false } });
    await tx.user.updateMany({ where: { id: keptIds }, data: { status: 'DEACTIVATED' } });

    // Only empty ones: real products may be in a sample category by now. A
    // parent is empty once its children are gone, hence the loop.
    let categories = 0;
    while (withCategories) {
      const { count } = await tx.category.deleteMany({ where: { isSample: true, products: { none: {} }, children: { none: {} } } });
      if (count === 0) break;
      categories += count;
    }

    await rememberLoaded(tx as unknown as typeof prisma);
    return { products: unsold.length, hiddenProducts: sold.length, accounts: users.count, closedAccounts: kept.length, coupons: coupons.count, categories };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60_000 }).catch((error) => {
    // P2034: changed meanwhile. P2003: someone just ordered one of the products.
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2034', 'P2003'].includes(error.code)) {
      throw new ApiError(409, 'A customer changed something at the same moment, so nothing was removed. Please try again.');
    }
    throw error;
  });

  invalidateProductCache();
  invalidateCategoryCache();
  invalidateSearchCache();
  await redisService.clearPattern('categories:*').catch(() => undefined);
  return result;
}

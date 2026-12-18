import { Prisma } from "@prisma/client";
import prisma from "../config/database.js";
import { ApiError } from "../middleware/error.middleware.js";
import { redisService } from "./redis.service.js";
import { FLASH_SALES_CACHE_PREFIX, HOMEPAGE_CACHE_KEY } from "./recommendation.service.js";
import { generateSlug } from "../utils/helpers.js";
import { CreateProductInput, UpdateProductInput } from "../utils/validators.js";
import { storeService } from './store.service.js';
import { VISIBLE_PRODUCT, isStoreClosed } from '../utils/product-visibility.js';

const CACHE_TTL = 3600;
/** The largest number the database's Int can hold */
const MAX_INT = 2_147_483_647;
const MAX_PAGE = 100_000;

/**
 * Shopper-facing listing filters shared by /api/products and /api/categories/:slug.
 * Returns conditions to AND together.
 */
export function listingFilters(q: {
  inStock?: unknown;
  region?: unknown;
  minRating?: unknown;
  onSale?: unknown;
}): Prisma.ProductWhereInput[] {
  const and: Prisma.ProductWhereInput[] = [];

  if (q.inStock === "true") {
    and.push({ OR: [{ trackInventory: false }, { stockQuantity: { gt: 0 } }, { allowBackorder: true }] });
  }

  if (typeof q.region === "string" && q.region) {
    const regions = q.region.split(",").map((r) => r.trim()).filter(Boolean).slice(0, 16);
    if (regions.length) and.push({ seller: { ghanaRegion: { in: regions } } });
  }

  if (typeof q.minRating === "string" && /^[1-5]$/.test(q.minRating)) {
    and.push({ averageRating: { gte: Number(q.minRating) } });
  }

  if (q.onSale === "true") {
    // Compare-at price higher than the selling price
    and.push({ comparePriceInPesewas: { gt: prisma.product.fields.priceInPesewas } });
  }

  return and;
}

/** What product lists send for each product (cards need the store, options and stock). */
/** What a list of products reads: enough for a product card, nothing more */
export const LISTING_INCLUDE = {
  category: { select: { id: true, name: true, slug: true } },
  images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true, altText: true } },
  seller: { select: { id: true, businessName: true, slug: true, ghanaRegion: true } },
} satisfies Prisma.ProductInclude;

/** The columns of a product a card can use. */
interface CardSource {
  id: string;
  name: string;
  slug: string;
  priceInPesewas: number;
  comparePriceInPesewas: number | null;
  averageRating: unknown;
  reviewCount: number;
  salesCount: number;
  isFeatured: boolean;
  hasVariants: boolean;
  trackInventory: boolean;
  allowBackorder: boolean;
  stockQuantity: number;
  createdAt: Date;
  updatedAt: Date;
  category?: { id: string; name: string; slug: string } | null;
  images?: { url: string; altText?: string | null }[];
  seller?: { id: string; businessName: string; slug: string | null; ghanaRegion?: string | null } | null;
}

/**
 * A product as lists send it (product list, search, home page rows, category pages):
 * what a product card shows. Not the description, nor what only the seller should see
 * (exact stock, SKU, barcode, views): a list is a fraction of the size, and nothing leaks.
 */
export function toListingProduct(product: CardSource) {
  const compare = product.comparePriceInPesewas;
  const image = product.images?.[0];
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    priceInPesewas: product.priceInPesewas,
    comparePriceInPesewas: compare,
    priceInCedis: product.priceInPesewas / 100,
    comparePriceInCedis: compare ? compare / 100 : null,
    discountPercentage: compare && product.priceInPesewas < compare ? Math.round(((compare - product.priceInPesewas) / compare) * 100) : null,
    averageRating: Number(product.averageRating) || 0,
    reviewCount: product.reviewCount,
    salesCount: product.salesCount,
    isFeatured: product.isFeatured,
    hasVariants: product.hasVariants,
    inStock: !product.trackInventory || product.stockQuantity > 0 || product.allowBackorder,
    image: image?.url ?? null,
    images: image ? [{ url: image.url, altText: image.altText ?? null }] : [],
    category: product.category ? { id: product.category.id, name: product.category.name, slug: product.category.slug } : null,
    seller: product.seller
      ? { id: product.seller.id, businessName: product.seller.businessName, slug: product.seller.slug, ghanaRegion: product.seller.ghanaRegion ?? null }
      : null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

/** A web address for this product name that no other product has. */
async function freeSlug(name: string, ownId?: string): Promise<string> {
  const base = generateSlug(name);
  for (let suffix = 0; ; suffix++) {
    const slug = suffix ? `${base}-${suffix}` : base;
    const taken = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (!taken || taken.id === ownId) return slug;
  }
}

type VariantInput = NonNullable<CreateProductInput["variants"]>[number];

const totalStock = (variants: VariantInput[]) =>
  variants.reduce((sum, variant) => sum + (variant.stockQuantity ?? 0), 0);

/**
 * Make a product's options match the list. Options that stay keep their id, so
 * they also stay in shoppers' carts and linked to past orders.
 */
async function saveVariants(tx: Prisma.TransactionClient, productId: string, variants: VariantInput[]) {
  const keep = variants.flatMap(({ id }) => (id ? [id] : []));
  await tx.productVariant.deleteMany({ where: { productId, id: { notIn: keep } } });
  for (const { id, ...data } of variants) {
    if (id) {
      const { count } = await tx.productVariant.updateMany({ where: { id, productId }, data });
      if (!count) throw new ApiError(409, "One of the options was just removed. Refresh the page and try again.");
    } else {
      await tx.productVariant.create({ data: { ...data, productId } });
    }
  }
}

/** Forget every cached store page that may show this product. */
export async function clearProductCaches(product: { id: string; slug: string; sku?: string | null }) {
  const dealKey = `deal-of-the-day:${new Date().toISOString().split("T")[0]}`;
  const deal = await redisService.get<{ product?: { id: string } }>(dealKey);

  await Promise.all([
    redisService.del(`products:detail:${product.id}`),
    redisService.del(`products:detail:${product.slug}`),
    product.sku ? redisService.del(`products:detail:${product.sku}`) : undefined,
    redisService.clearPattern("products:list:*"),
    redisService.clearPattern("products:facets:*"),
    redisService.del(HOMEPAGE_CACHE_KEY),
    redisService.clearPattern(`${FLASH_SALES_CACHE_PREFIX}:*`),
    deal?.product?.id === product.id ? redisService.del(dealKey) : undefined,
  ]);
}

/**
 * Clear every cached product page and list: for changes that touch many
 * products at once, such as suspending a store.
 */
export async function clearAllProductCaches() {
  await Promise.all([
    redisService.clearPattern("products:*"),
    redisService.clearPattern("categories:*"),
    redisService.del(HOMEPAGE_CACHE_KEY),
    redisService.clearPattern(`${FLASH_SALES_CACHE_PREFIX}:*`),
    redisService.del(`deal-of-the-day:${new Date().toISOString().split("T")[0]}`),
  ]);
}

export class ProductService {
  /**
   * Filter options for a listing: seller regions, sellers and the price range
   * of active products matching the category/search (other filters ignored,
   * so options don't vanish as the shopper narrows down). For one store, also
   * the categories it sells in.
   */
  async getProductFacets(query: { category?: string; search?: string; seller?: string }) {
    const cacheKey = `products:facets:${JSON.stringify(query)}`;
    const cached = await redisService.get(cacheKey);
    if (cached) return cached;

    const where: any = { ...VISIBLE_PRODUCT };
    if (query.category) {
      const cat = await prisma.category.findFirst({
        where: { OR: [{ id: query.category }, { slug: query.category }] },
        include: { children: { select: { id: true } } },
      });
      if (cat) where.categoryId = { in: [cat.id, ...cat.children.map((c) => c.id)] };
    }
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }

    if (query.seller) where.seller = { OR: [{ id: query.seller }, { slug: query.seller }] };

    const [categories, bySeller, price] = await Promise.all([
      query.seller
        ? prisma.category.findMany({ where: { products: { some: where } }, select: { slug: true, name: true }, orderBy: { name: "asc" } })
        : undefined,
      prisma.product.groupBy({ by: ["sellerId"], where, _count: { _all: true } }),
      prisma.product.aggregate({ where, _min: { priceInPesewas: true }, _max: { priceInPesewas: true } }),
    ]);
    const sellerIds = bySeller.map((g) => g.sellerId).filter((id): id is string => !!id);
    const sellers = await prisma.sellerProfile.findMany({
      where: { id: { in: sellerIds } },
      select: { id: true, slug: true, businessName: true, ghanaRegion: true },
    });

    const regionCounts = new Map<string, number>();
    const sellerList = sellers.map((s) => {
      const count = bySeller.find((g) => g.sellerId === s.id)?._count._all ?? 0;
      if (s.ghanaRegion) regionCounts.set(s.ghanaRegion, (regionCounts.get(s.ghanaRegion) ?? 0) + count);
      return { slug: s.slug, name: s.businessName, count };
    }).sort((a, b) => b.count - a.count);

    const result = {
      success: true,
      data: {
        regions: [...regionCounts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
        sellers: sellerList,
        ...(categories ? { categories } : {}),
        price: {
          minInPesewas: price._min.priceInPesewas ?? 0,
          maxInPesewas: price._max.priceInPesewas ?? 0,
        },
      },
    };
    await redisService.set(cacheKey, result, 300);
    return result;
  }

  async getProducts(query: any) {
    const {
      page = "1",
      limit = "20",
      category,
      search,
      inStock,
      minPrice,
      maxPrice,
      sortBy = "createdAt",
      order = "desc",
      featured,
      seller,
      region,
      minRating,
      onSale,
    } = query;

    const pageNum = Math.min(parseInt(page as string, 10) || 1, MAX_PAGE);
    const limitNum = Math.min(parseInt(limit as string, 10) || 20, 50);
    const skip = (pageNum - 1) * limitNum;

    const cacheKey = `products:list:${JSON.stringify(query)}`;
    const cachedData = await redisService.get(cacheKey);
    if (cachedData) return cachedData;

    const where: any = { ...VISIBLE_PRODUCT };

    if (category) {
      const cat = await prisma.category.findFirst({
        where: {
          OR: [{ id: category as string }, { slug: category as string }],
        },
        include: { children: { select: { id: true } } },
      });
      if (cat) {
        const categoryIds = [cat.id, ...cat.children.map((c) => c.id)];
        where.categoryId = { in: categoryIds };
      } else {
        where.categoryId = "non-existent";
      }
    }

    // Each OR-group goes into AND, so search and "in stock" can be combined
    // (they used to overwrite each other through the same where.OR key).
    const and: any[] = [];

    if (search) {
      and.push({ OR: [
        { name: { contains: search as string, mode: "insensitive" } },
        { description: { contains: search as string, mode: "insensitive" } },
        { sku: { equals: search as string, mode: "insensitive" } },
      ] });
    }

    and.push(...listingFilters({ inStock, region, minRating, onSale }));

    if (and.length) where.AND = and;

    if (minPrice || maxPrice) {
      where.priceInPesewas = {};
      if (minPrice) where.priceInPesewas.gte = Math.min(parseInt(minPrice as string, 10), MAX_INT);
      if (maxPrice) where.priceInPesewas.lte = Math.min(parseInt(maxPrice as string, 10), MAX_INT);
    }

    if (featured === "true") where.isFeatured = true;

    if (seller) {
      const sellerProfile = await prisma.sellerProfile.findFirst({
        where: { OR: [{ id: seller as string }, { slug: seller as string }] },
        select: { id: true },
      });
      if (sellerProfile) where.sellerId = sellerProfile.id;
      else where.sellerId = "non-existent";
    }

    const SORTABLE = ["priceInPesewas", "averageRating", "createdAt", "name", "salesCount"];
    const sortField = SORTABLE.includes(sortBy as string) ? (sortBy as string) : "createdAt";
    // Stable secondary order so pages don't shuffle when values tie
    const orderBy: any[] = [{ [sortField]: order === "asc" ? "asc" : "desc" }, { id: "asc" }];

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: LISTING_INCLUDE,
        orderBy,
        skip,
        take: limitNum,
      }),
      prisma.product.count({ where }),
    ]);

    const transformedProducts = products.map(toListingProduct);

    const result = {
      success: true,
      data: {
        products: transformedProducts,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
        },
      },
    };

    await redisService.set(cacheKey, result, CACHE_TTL);
    return result;
  }

  async getProductById(id: string, user: any) {
    const cacheKey = `products:detail:${id}`;
    let product = await redisService.get<any>(cacheKey);

    if (!product) {
      product = await prisma.product.findFirst({
        where: { OR: [{ id }, { slug: id }, { sku: id }] },
        include: {
          category: true,
          seller: {
            select: {
              id: true,
              businessName: true,
              slug: true,
              logoUrl: true,
              ghanaRegion: true,
              businessAddress: true,
              isActive: true,
              isPaused: true,
              isVerified: true,
            },
          },
          images: { orderBy: { sortOrder: "asc" } },
          variants: true,
          reviews: {
            where: { isApproved: true },
            include: {
              user: {
                select: { firstName: true, lastName: true, avatarUrl: true },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 5,
          },
        },
      });

      if (product) await redisService.set(cacheKey, product, CACHE_TTL);
    }

    if (!product) throw new ApiError(404, "Product not found.");

    if (!product.isActive || isStoreClosed(product.seller)) {
      const isOwner =
        user?.role === "SELLER" && user?.sellerProfile?.id === product.sellerId;
      if (!isOwner) throw new ApiError(404, "Product not found.");
    }

    prisma.product
      .update({ where: { id: product.id }, data: { views: { increment: 1 } } })
      .catch(console.error);

    return {
      product: {
        ...product,
        priceInCedis: product.priceInPesewas / 100,
        comparePriceInCedis: product.comparePriceInPesewas
          ? product.comparePriceInPesewas / 100
          : null,
        inStock:
          !product.trackInventory ||
          product.stockQuantity > 0 ||
          product.allowBackorder,
        image: product.images[0]?.url || null,
      },
    };
  }

  async getRelatedProducts(id: string) {
    const limit = 5;
    const product = await prisma.product.findFirst({
      where: { OR: [{ id }, { slug: id }] },
      select: {
        id: true,
        categoryId: true,
        category: { select: { parentId: true } },
      },
    });

    if (!product) throw new ApiError(404, "Product not found");

    const relatedProducts = await prisma.product.findMany({
      where: {
        id: { not: product.id },
        ...VISIBLE_PRODUCT,
        OR: [{ categoryId: product.categoryId }],
      },
      include: LISTING_INCLUDE,
      orderBy: [{ views: "desc" }, { id: "asc" }],
      take: limit,
    });

    return relatedProducts.map(toListingProduct);
  }

  async createProduct(
    data: CreateProductInput & { images?: string[]; variants?: CreateProductInput["variants"] },
    user: any,
  ) {
    const { images, variants, ...productData } = data;

    let sellerId = productData.sellerId;
    // Featuring products is the platform's decision, not the seller's
    delete (productData as any).isFeatured;
    if (!user.sellerProfile)
      throw new ApiError(
        400,
        "Seller profile not found. Please complete your seller profile.",
      );
    sellerId = user.sellerProfile.id;

    const slug = await freeSlug(productData.name);
    if (variants?.length) productData.stockQuantity = totalStock(variants);

    if (productData.sku) {
      const existingSku = await prisma.product.findUnique({
        where: { sku: productData.sku },
      });
      if (existingSku)
        throw new ApiError(409, "A product with this SKU already exists.");
    }

    const product = await prisma.product.create({
      data: {
        ...productData,
        slug,
        sellerId,
        images:
          images && images.length > 0
            ? {
                create: images.map((url, index) => ({
                  url,
                  isPrimary: index === 0,
                  sortOrder: index,
                })),
              }
            : undefined,
        hasVariants: variants && variants.length > 0 ? true : false,
        variants:
          variants && variants.length > 0
            ? { create: variants.map(({ id: _id, ...variant }) => variant) }
            : undefined,
      },
      include: {
        category: true,
        images: { orderBy: { sortOrder: "asc" } },
        variants: true,
      },
    });

    // The lists and the store page were saved without it.
    await clearProductCaches(product);
    if (product.isActive) {
      storeService
        .tellFollowers({ name: product.name, slug: product.slug, sellerId: sellerId! })
        .catch((error) => console.error("[stores] Telling followers about a new product failed:", error));
    }

    return {
      product: { ...product, priceInCedis: product.priceInPesewas / 100 },
    };
  }

  async updateProduct(
    id: string,
    data: UpdateProductInput & { images?: string[]; variants?: CreateProductInput["variants"] },
    user: any,
  ) {
    const { images, variants, ...updateData } = data;

    const existingProduct = await prisma.product.findUnique({ where: { id } });
    if (!existingProduct) throw new ApiError(404, "Product not found.");

    if (!user.sellerProfile)
      throw new ApiError(403, "Seller profile not found.");
    if (existingProduct.sellerId !== user.sellerProfile.id)
      throw new ApiError(403, "You can only update your own products.");
    if (updateData.isActive && existingProduct.hiddenByAdmin)
      throw new ApiError(
        403,
        "This product was hidden by an admin. Please contact support to have it shown again.",
      );
    // A seller can't move a product to another store or feature it
    delete (updateData as any).sellerId;
    delete (updateData as any).isFeatured;

    if (updateData.name && updateData.name !== existingProduct.name) {
      (updateData as any).slug = await freeSlug(updateData.name, id);
    }

    if (updateData.sku && updateData.sku !== existingProduct.sku) {
      const existingSku = await prisma.product.findFirst({
        where: { sku: updateData.sku, id: { not: id } },
      });
      if (existingSku)
        throw new ApiError(409, "A product with this SKU already exists.");
    }

    if (variants !== undefined) {
      (updateData as any).hasVariants = variants.length > 0;
      if (variants.length) updateData.stockQuantity = totalStock(variants);
    }

    const product = await prisma.$transaction(async (tx) => {
      if (
        updateData.stockQuantity !== undefined &&
        updateData.stockQuantity !== existingProduct.stockQuantity
      ) {
        const quantityChange =
          updateData.stockQuantity - existingProduct.stockQuantity;
        const action = quantityChange > 0 ? "RESTOCK" : "ADJUSTMENT";
        await tx.inventoryLog.create({
          data: {
            productId: id,
            action,
            quantityChange,
            previousQuantity: existingProduct.stockQuantity,
            newQuantity: updateData.stockQuantity,
            userId: user?.id,
            notes: "Manual update via Product Edit",
          },
        });
      }

      if (images !== undefined) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        if (images.length > 0) {
          await tx.productImage.createMany({
            data: images.map((url, index) => ({
              productId: id,
              url,
              isPrimary: index === 0,
              sortOrder: index,
            })),
          });
        }
      }

      if (variants !== undefined) await saveVariants(tx, id, variants);

      return tx.product.update({
        // Checked again here, in case an admin hid the product in the meantime.
        where: updateData.isActive ? { id, hiddenByAdmin: false } : { id },
        data: updateData,
        include: {
          category: true,
          images: { orderBy: { sortOrder: "asc" } },
          variants: true,
        },
      });
    });

    // The old details: a renamed product is still cached under its old link.
    await clearProductCaches(existingProduct);

    return {
      product: { ...product, priceInCedis: product.priceInPesewas / 100 },
    };
  }

  /**
   * Deal of the Day Algorithm
   *
   * Selects a single product daily using a weighted scoring system inspired
   * by Jumia/Amazon deal algorithms. The same deal is served to all users
   * for 24 hours (midnight-to-midnight UTC), cached in Redis.
   *
   * Scoring: discount(35%) + sales(25%) + rating(20%) + views(10%) + recency(10%)
   */
  async getDealOfTheDay() {
    const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
    const cacheKey = `deal-of-the-day:${today}`;

    // 1. Check Redis cache first
    const cached = await redisService.get<any>(cacheKey);
    if (cached) return cached;

    // 2. Fetch eligible products (discounted, in-stock, active, with images)
    const candidates = await prisma.product.findMany({
      where: {
        ...VISIBLE_PRODUCT,
        comparePriceInPesewas: { not: null },
        stockQuantity: { gte: 5 },
        images: { some: {} },
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: { sortOrder: "asc" }, take: 3 },
        seller: {
          select: { id: true, businessName: true, slug: true, logoUrl: true },
        },
      },
      take: 100, // Evaluate top 100 candidates max for performance
      orderBy: { salesCount: "desc" },
    });

    if (candidates.length === 0) return null;

    // 3. Get recent deal history to avoid repeats (last 7 days)
    const historyKey = "deal-of-the-day:history";
    const recentDealIds: string[] =
      (await redisService.get<string[]>(historyKey)) || [];

    // 4. Calculate scoring metrics across all candidates for normalization
    const maxSales = Math.max(...candidates.map((p) => p.salesCount), 1);
    const maxViews = Math.max(...candidates.map((p) => p.views), 1);
    const now = Date.now();

    // 5. Score each candidate
    const scored = candidates
      .map((product) => {
        const comparePrice = product.comparePriceInPesewas!;
        const currentPrice = product.priceInPesewas;

        // Discount percentage (must be >= 10% to qualify)
        const discountPct =
          ((comparePrice - currentPrice) / comparePrice) * 100;
        if (discountPct < 10 || currentPrice >= comparePrice) return null;

        // Normalized scores (0-1 range)
        const discountScore = Math.min(discountPct / 70, 1); // Cap at 70% discount
        const salesScore = product.salesCount / maxSales;
        const ratingScore = Number(product.averageRating) / 5;
        const viewsScore = product.views / maxViews;

        // Recency: products created in last 30 days get full score, decays over 180 days
        const ageInDays =
          (now - new Date(product.createdAt).getTime()) / (1000 * 60 * 60 * 24);
        const recencyScore = Math.max(0, 1 - ageInDays / 180);

        // Weighted total
        let totalScore =
          discountScore * 0.35 +
          salesScore * 0.25 +
          ratingScore * 0.2 +
          viewsScore * 0.1 +
          recencyScore * 0.1;

        // Penalty for recent deals (reduce score by 80% if featured in last 7 days)
        if (recentDealIds.includes(product.id)) {
          totalScore *= 0.2;
        }

        // Deterministic daily variation using date seed
        // This prevents the same product from winning every day when scores are close
        const dateSeed = today
          .split("-")
          .reduce((sum, n) => sum + parseInt(n), 0);
        const productSeed =
          product.id.charCodeAt(0) +
          product.id.charCodeAt(product.id.length - 1);
        const variation = ((dateSeed * productSeed) % 100) / 1000; // 0-0.1 range
        totalScore += variation;

        return {
          product,
          totalScore,
          discountPct: Math.round(discountPct),
        };
      })
      .filter(Boolean) as {
      product: any;
      totalScore: number;
      discountPct: number;
    }[];

    if (scored.length === 0) return null;

    // 6. Select the highest scoring product
    scored.sort((a, b) => b.totalScore - a.totalScore);
    const winner = scored[0];
    const product = winner.product;

    // 7. Calculate deal end time (midnight UTC tonight)
    const endOfDay = new Date(today + "T23:59:59.999Z");
    const ttlSeconds = Math.max(
      1,
      Math.floor((endOfDay.getTime() - Date.now()) / 1000),
    );

    // 8. Build the response
    const totalStock = product.stockQuantity + product.salesCount;
    const soldPercentage =
      totalStock > 0 ? Math.round((product.salesCount / totalStock) * 100) : 0;

    const dealData = {
      product: {
        id: product.id,
        name: product.name,
        slug: product.slug,
        description: product.description,
        priceInPesewas: product.priceInPesewas,
        priceInCedis: product.priceInPesewas / 100,
        comparePriceInPesewas: product.comparePriceInPesewas,
        comparePriceInCedis: product.comparePriceInPesewas! / 100,
        image: product.images[0]?.url || null,
        images: product.images,
        category: product.category,
        seller: product.seller,
        averageRating: Number(product.averageRating),
        reviewCount: product.reviewCount,
        stockQuantity: product.stockQuantity,
        salesCount: product.salesCount,
      },
      deal: {
        discountPercentage: winner.discountPct,
        savingsInPesewas:
          product.comparePriceInPesewas! - product.priceInPesewas,
        savingsInCedis:
          (product.comparePriceInPesewas! - product.priceInPesewas) / 100,
        endsAt: endOfDay.toISOString(),
        stockAvailable: product.stockQuantity,
        stockSold: product.salesCount,
        soldPercentage,
      },
    };

    // 9. Cache the result until midnight
    await redisService.set(cacheKey, dealData, ttlSeconds);

    // 10. Update deal history (keep last 7 product IDs)
    const updatedHistory = [
      product.id,
      ...recentDealIds.filter((id) => id !== product.id),
    ].slice(0, 7);
    await redisService.set(historyKey, updatedHistory, 7 * 24 * 60 * 60); // 7 days TTL

    return dealData;
  }

  async deleteProduct(id: string, user: any) {
    const product = await prisma.product.findUnique({ where: { id } });
    if (!product) throw new ApiError(404, "Product not found.");

    if (!user.sellerProfile)
      throw new ApiError(403, "Seller profile not found.");
    if (product.sellerId !== user.sellerProfile.id)
      throw new ApiError(403, "You can only delete your own products.");

    const orderCount = await prisma.orderItem.count({
      where: { productId: id },
    });

    if (orderCount > 0) {
      await prisma.product.update({ where: { id }, data: { isActive: false } });
      await clearProductCaches(product);
      return {
        success: true,
        message: "Product deactivated (preserved for order history).",
      };
    } else {
      await prisma.product.delete({ where: { id } });
      await clearProductCaches(product);
      return { success: true, message: "Product deleted successfully!" };
    }
  }
}

export const productService = new ProductService();

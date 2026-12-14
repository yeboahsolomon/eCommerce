import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { logAdminActivity } from './admin-activity.service.js';

export type AdminProductStatus = 'all' | 'active' | 'hidden' | 'out-of-stock' | 'low-stock';

export class AdminInventoryService {
  /**
   * Every product on the platform, including hidden ones, newest first,
   * with the seller and category for each.
   */
  async listProducts({
    page = 1,
    limit = 20,
    search,
    status = 'all',
  }: { page?: number; limit?: number; search?: string; status?: AdminProductStatus }) {
    const take = Math.min(Math.max(limit, 1), 100);
    const skip = (Math.max(page, 1) - 1) * take;

    const where: Prisma.ProductWhereInput = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
        { seller: { businessName: { contains: search, mode: 'insensitive' } } },
      ];
    }
    if (status === 'active') where.isActive = true;
    if (status === 'hidden') where.isActive = false;
    if (status === 'out-of-stock') {
      where.isActive = true;
      where.trackInventory = true;
      where.stockQuantity = { lte: 0 };
    }
    if (status === 'low-stock') {
      // Prisma can't compare two columns, so find the ids with SQL first.
      const ids = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Product"
        WHERE "trackInventory" = true AND "isActive" = true
          AND "stockQuantity" > 0 AND "stockQuantity" <= "lowStockThreshold"
      `;
      where.id = { in: ids.map((r) => r.id) };
    }

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          name: true,
          slug: true,
          sku: true,
          priceInPesewas: true,
          stockQuantity: true,
          lowStockThreshold: true,
          trackInventory: true,
          isActive: true,
          createdAt: true,
          category: { select: { name: true } },
          seller: { select: { id: true, businessName: true, slug: true } },
          images: { take: 1, orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], select: { url: true } },
        },
      }),
      prisma.product.count({ where }),
    ]);

    return {
      products: products.map(({ images, ...p }) => ({
        ...p,
        priceInCedis: p.priceInPesewas / 100,
        image: images[0]?.url ?? null,
      })),
      pagination: { page: Math.max(page, 1), limit: take, total, pages: Math.ceil(total / take) },
    };
  }

  /** Hide a product from the storefront, or show it again. Orders that used it are untouched. */
  async setProductActive(productId: string, isActive: boolean) {
    const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!product) return null;
    return prisma.product.update({
      where: { id: productId },
      data: { isActive },
      select: { id: true, name: true, isActive: true },
    });
  }

  async getLowStockProducts() {
    return prisma.$queryRaw`
      SELECT id, name, slug, sku, "stockQuantity", "lowStockThreshold"
      FROM "Product"
      WHERE "trackInventory" = true
        AND "stockQuantity" <= "lowStockThreshold"
        AND "isActive" = true
      ORDER BY "stockQuantity" ASC
      LIMIT 50
    `;
  }

  async updateStock(productId: string, stockQuantity: number, reason: string, req: any) {
    const adminId = req.user.id;

    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { stockQuantity: true, name: true },
    });

    if (!product) {
      throw new Error('Product not found');
    }

    const previousQuantity = product.stockQuantity;
    const change = stockQuantity - previousQuantity;

    const [updatedProduct] = await prisma.$transaction([
      prisma.product.update({ where: { id: productId }, data: { stockQuantity } }),
      prisma.inventoryLog.create({
        data: {
          productId,
          action: change > 0 ? 'RESTOCK' : 'ADJUSTMENT',
          quantityChange: change,
          previousQuantity,
          newQuantity: stockQuantity,
          userId: adminId,
          notes: reason || 'Stock adjusted by admin',
        },
      }),
    ]);

    logAdminActivity({
      req,
      action: 'UPDATE_INVENTORY',
      entityType: 'product',
      entityId: productId,
      details: { productName: product.name, previousQuantity, newQuantity: stockQuantity, change },
    });

    return { productId, previousQuantity, newQuantity: stockQuantity, change };
  }
}

export const adminInventoryService = new AdminInventoryService();

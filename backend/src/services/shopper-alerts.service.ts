import { prisma } from '../config/database.js';
import { config } from '../config/env.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';
import { emailService } from './email.service.js';

const BATCH = 200;

interface AlertProduct {
  stockQuantity: number;
  trackInventory: boolean;
  allowBackorder: boolean;
  hasVariants: boolean;
  variants: { name: string; stockQuantity: number }[];
}

/** Can this product (or the named option of it) be bought right now? */
export function isBuyable(product: AlertProduct, variantName = ''): boolean {
  const alwaysBuyable = !product.trackInventory || product.allowBackorder;
  if (variantName) {
    const variant = product.variants.find((v) => v.name === variantName);
    return !!variant && (alwaysBuyable || variant.stockQuantity > 0);
  }
  if (alwaysBuyable) return true;
  return product.hasVariants ? product.variants.some((v) => v.stockQuantity > 0) : product.stockQuantity > 0;
}

const cedis = (pesewas: number) => `₵${(pesewas / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

async function tell(
  user: { id: string; email: string; firstName: string },
  slug: string,
  notice: { heading: string; message: string },
) {
  await prisma.notification.create({
    data: { userId: user.id, type: 'PROMOTION', title: notice.heading, message: notice.message, linkUrl: `/product/${slug}` },
  });
  await emailService.sendShopperUpdateEmail({
    to: user.email,
    name: user.firstName,
    ...notice,
    buttonText: 'View product',
    url: `${config.frontendUrl}/product/${slug}`,
  });
}

/** One failed notice must not stop the rest. */
async function quietly(label: string, work: () => Promise<void>) {
  try {
    await work();
  } catch (error) {
    console.error(`[shopper-alerts] ${label} failed:`, error);
  }
}

/** Tell shoppers who asked that a product is back. Each alert is used once. */
export async function sendBackInStockAlerts(): Promise<number> {
  let sent = 0;
  let cursor: string | undefined;
  for (;;) {
    const alerts = await prisma.stockAlert.findMany({
      where: { product: VISIBLE_PRODUCT },
      select: {
        id: true,
        variantName: true,
        user: { select: { id: true, email: true, firstName: true } },
        product: {
          select: {
            name: true, slug: true, stockQuantity: true, trackInventory: true, allowBackorder: true, hasVariants: true,
            variants: { select: { name: true, stockQuantity: true } },
          },
        },
      },
      orderBy: { id: 'asc' },
      take: BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    for (const alert of alerts) {
      if (!isBuyable(alert.product, alert.variantName)) continue;
      await quietly(`stock alert ${alert.id}`, async () => {
        // Deleting it is the claim: two servers can't both send it.
        const { count } = await prisma.stockAlert.deleteMany({ where: { id: alert.id } });
        if (count === 0) return;
        const name = alert.variantName ? `${alert.product.name} (${alert.variantName})` : alert.product.name;
        await tell(alert.user, alert.product.slug, {
          heading: 'Back in stock',
          message: `${name} is available again. Stock can run out quickly, so order soon if you still want it.`,
        });
        sent++;
      });
    }
    if (alerts.length < BATCH) return sent;
    cursor = alerts[alerts.length - 1].id;
  }
}

/** Tell shoppers when something on their wishlist costs less than when they saved it. */
export async function sendPriceDropAlerts(): Promise<number> {
  // Items saved before this feature existed start from today's price.
  await prisma.$executeRaw`
    UPDATE "WishlistItem" w SET "priceWhenSavedInPesewas" = p."priceInPesewas"
    FROM "Product" p WHERE p.id = w."productId" AND w."priceWhenSavedInPesewas" IS NULL
  `;

  let sent = 0;
  for (;;) {
    const drops = await prisma.$queryRaw<
      { itemId: string; oldPrice: number; newPrice: number; name: string; slug: string; id: string; email: string; firstName: string }[]
    >`
      SELECT w.id AS "itemId", w."priceWhenSavedInPesewas" AS "oldPrice", p."priceInPesewas" AS "newPrice",
             p.name, p.slug, u.id, u.email, u."firstName"
      FROM "WishlistItem" w
      JOIN "Product" p ON p.id = w."productId"
      LEFT JOIN "SellerProfile" s ON s.id = p."sellerId"
      JOIN "Wishlist" l ON l.id = w."wishlistId"
      JOIN "User" u ON u.id = l."userId"
      WHERE p."priceInPesewas" < w."priceWhenSavedInPesewas"
        AND p."isActive" AND COALESCE(s."isActive", true)
      ORDER BY w.id LIMIT ${BATCH}
    `;
    let claimed = 0;
    for (const drop of drops) {
      await quietly(`price drop ${drop.itemId}`, async () => {
        // Moving the saved price down is the claim, and stops repeat notices.
        const { count } = await prisma.wishlistItem.updateMany({
          where: { id: drop.itemId, priceWhenSavedInPesewas: drop.oldPrice },
          data: { priceWhenSavedInPesewas: drop.newPrice },
        });
        if (count === 0) return;
        claimed++;
        await tell(drop, drop.slug, {
          heading: 'Price drop on your wishlist',
          message: `${drop.name} is now ${cedis(drop.newPrice)}, down from ${cedis(drop.oldPrice)}.`,
        });
        sent++;
      });
    }
    // Stop when done, or when nothing moves (e.g. the database refuses writes).
    if (drops.length < BATCH || claimed === 0) return sent;
  }
}

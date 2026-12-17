import type { OrderStatus, Prisma, SellerOrderStatus } from '@prisma/client';
import prisma from '../config/database.js';

/** The customer hasn't paid (yet), so there is nothing for the seller to do or count. */
export const UNPAID_ORDER_STATUSES: OrderStatus[] = ['PENDING', 'PAYMENT_PENDING', 'FAILED'];

const CLOSED_PART_STATUSES: SellerOrderStatus[] = ['CANCELLED', 'REFUNDED'];

/** Orders that count as sales: placed for real, and not cancelled or refunded since. */
export const SOLD_SELLER_ORDER = {
  status: { notIn: CLOSED_PART_STATUSES },
  order: { status: { notIn: UNPAID_ORDER_STATUSES } },
} satisfies Prisma.SellerOrderWhereInput;

/** Products whose stock (or the stock of one of their options) is down to the limit or less. */
function stockAtMost(limit: {
  product: number | Prisma.IntFieldRefInput<'Product'>;
  variant: number | Prisma.IntFieldRefInput<'ProductVariant'>;
}): Prisma.ProductWhereInput {
  return {
    trackInventory: true,
    OR: [
      { hasVariants: false, stockQuantity: { lte: limit.product } },
      { hasVariants: true, variants: { some: { stockQuantity: { lte: limit.variant } } } },
    ],
  };
}

export const OUT_OF_STOCK = stockAtMost({ product: 0, variant: 0 });

/** Stock at or below the alert level the seller set on the product; includes what is out of stock. */
export const lowStock = () =>
  stockAtMost({ product: prisma.product.fields.lowStockThreshold, variant: prisma.productVariant.fields.lowStockThreshold });

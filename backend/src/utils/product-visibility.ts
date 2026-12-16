import type { Prisma } from '@prisma/client';

/**
 * Products shoppers can see and buy: switched on, and not from a suspended
 * store. Products without a seller belong to the platform and are included.
 */
export const VISIBLE_PRODUCT = {
  isActive: true,
  NOT: { seller: { isActive: false } },
} satisfies Prisma.ProductWhereInput;

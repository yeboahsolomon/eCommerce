import type { Prisma } from '@prisma/client';

/**
 * Products shoppers can see and buy: switched on, and not from a store that is
 * suspended (by an admin) or paused (by its seller). Products without a seller belong to the platform and are included.
 */
export const VISIBLE_PRODUCT = {
  isActive: true,
  NOT: { seller: { OR: [{ isActive: false }, { isPaused: true }] } },
} satisfies Prisma.ProductWhereInput;

/** The same rule about the store, for a product already loaded with its seller. */
export const isStoreClosed = (seller: { isActive?: boolean; isPaused?: boolean } | null | undefined) =>
  seller?.isActive === false || seller?.isPaused === true;

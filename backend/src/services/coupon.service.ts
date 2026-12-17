import prisma from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';

export interface AppliedCoupon {
  code: string;
  discountInPesewas: number;
  /** Each seller's share of the discount; adds up to discountInPesewas. */
  shares: Map<string, number>;
  /** false: each seller pays their share out of the sale. */
  paidByPlatform: boolean;
}

const cedis = (pesewas: number) => `₵${(pesewas / 100).toFixed(2)}`;

/** Checks that need more than one field; on an update, the saved values fill the gaps. */
export function assertCouponMakesSense(c: {
  discountType: string;
  discountValue: number;
  startsAt?: Date | string | null;
  expiresAt?: Date | string | null;
}) {
  if (c.discountType === 'percentage' && c.discountValue > 100) {
    throw new ApiError(400, 'A percentage discount cannot be more than 100%.');
  }
  if (c.startsAt && c.expiresAt && new Date(c.expiresAt) <= new Date(c.startsAt)) {
    throw new ApiError(400, 'The coupon must expire after it starts.');
  }
}

/** Split `amount` in proportion to each seller's goods, without losing a pesewa. */
function splitBySeller(amount: number, subtotals: Map<string, number>): Map<string, number> {
  const total = [...subtotals.values()].reduce((sum, value) => sum + value, 0);
  const shares = new Map<string, number>();
  let goodsSoFar = 0;
  let givenSoFar = 0;
  for (const [sellerId, subtotal] of subtotals) {
    goodsSoFar += subtotal;
    const upToHere = total > 0 ? Math.round((amount * goodsSoFar) / total) : 0;
    shares.set(sellerId, upToHere - givenSoFar);
    givenSoFar = upToHere;
  }
  return shares;
}

/**
 * What a coupon code takes off a cart. The checkout preview and order creation
 * both use this, so shoppers always pay the price they were shown.
 * Throws a 400 the shopper can read when the code can't be used.
 */
export async function applyCoupon(rawCode: string, sellerSubtotals: Map<string, number>): Promise<AppliedCoupon> {
  const code = rawCode.trim().toUpperCase();
  const coupon = await prisma.coupon.findUnique({ where: { code } });
  if (!coupon || !coupon.isActive) throw new ApiError(400, "This coupon code isn't valid.");

  const now = new Date();
  if (coupon.startsAt && coupon.startsAt > now) throw new ApiError(400, 'This coupon is not active yet.');
  if (coupon.expiresAt && coupon.expiresAt < now) throw new ApiError(400, 'This coupon has expired.');
  if (coupon.usageLimit && coupon.usageCount >= coupon.usageLimit) {
    throw new ApiError(400, 'This coupon has reached its usage limit.');
  }

  // A store's own coupon only counts towards that store's items.
  const eligible = coupon.sellerId
    ? new Map([...sellerSubtotals].filter(([sellerId]) => sellerId === coupon.sellerId))
    : sellerSubtotals;
  const subtotal = [...eligible.values()].reduce((sum, value) => sum + value, 0);
  if (subtotal <= 0) throw new ApiError(400, "This coupon doesn't apply to the items in your cart.");
  if (coupon.minOrderInPesewas && subtotal < coupon.minOrderInPesewas) {
    throw new ApiError(400, `Minimum order of ${cedis(coupon.minOrderInPesewas)} required for this coupon.`);
  }

  let discount = coupon.discountValue;
  if (coupon.discountType === 'percentage') {
    discount = Math.round((subtotal * coupon.discountValue) / 100);
    if (coupon.maxDiscountInPesewas) discount = Math.min(discount, coupon.maxDiscountInPesewas);
  }
  // A discount can make the goods free, never negative
  discount = Math.min(discount, subtotal);

  return { code, discountInPesewas: discount, shares: splitBySeller(discount, eligible), paidByPlatform: coupon.paidByPlatform };
}

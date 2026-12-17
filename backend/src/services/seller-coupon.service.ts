import { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { assertCouponMakesSense } from './coupon.service.js';

export interface SellerCouponInput {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderInPesewas?: number | null;
  maxDiscountInPesewas?: number | null;
  usageLimit?: number | null;
  startsAt?: string | null;
  expiresAt?: string | null;
  isActive?: boolean;
  /** Show the code to everybody on the store page */
  showOnStore?: boolean;
}

const SHOWN = {
  id: true, code: true, discountType: true, discountValue: true, minOrderInPesewas: true, maxDiscountInPesewas: true,
  usageLimit: true, usageCount: true, startsAt: true, expiresAt: true, isActive: true, showOnStore: true, createdAt: true,
} satisfies Prisma.CouponSelect;

const toDates = <T extends Partial<SellerCouponInput>>({ startsAt, expiresAt, ...rest }: T) => ({
  ...rest,
  ...(startsAt ? { startsAt: new Date(startsAt) } : {}),
  ...(expiresAt !== undefined ? { expiresAt: expiresAt ? new Date(expiresAt) : null } : {}),
});

async function ownCoupon(sellerId: string, id: string) {
  const coupon = await prisma.coupon.findFirst({ where: { id, sellerId } });
  if (!coupon) throw new ApiError(404, 'Coupon not found.');
  return coupon;
}

/** Coupons a store runs itself: only for its own items, and paid for by the store. */
export const sellerCouponService = {
  async list(sellerId: string, { page, limit }: { page: number; limit: number }) {
    const where = { sellerId };
    const [coupons, total] = await Promise.all([
      prisma.coupon.findMany({ where, select: SHOWN, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.coupon.count({ where }),
    ]);
    return { coupons, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
  },

  async create(sellerId: string, input: SellerCouponInput) {
    assertCouponMakesSense(input);
    try {
      return await prisma.coupon.create({
        data: { ...toDates(input), sellerId, paidByPlatform: false },
        select: SHOWN,
      });
    } catch (error) {
      // Codes are shared by the whole shop, so another store may have this one.
      if ((error as { code?: string }).code === 'P2002') throw new ApiError(409, `The code ${input.code} is already in use. Choose another one.`);
      throw error;
    }
  },

  /** The code itself can't change: shoppers may already have it. */
  async update(sellerId: string, id: string, changes: Partial<Omit<SellerCouponInput, 'code'>>) {
    const coupon = await ownCoupon(sellerId, id);
    const data = toDates(changes);
    assertCouponMakesSense({ ...coupon, ...data });
    return prisma.coupon.update({ where: { id: coupon.id }, data, select: SHOWN });
  },

  async remove(sellerId: string, id: string) {
    const coupon = await ownCoupon(sellerId, id);
    const { count } = await prisma.coupon.deleteMany({ where: { id: coupon.id, sellerId, usageCount: 0 } });
    if (!count) throw new ApiError(409, 'Customers have used this coupon, so it stays in your records. Turn it off instead.');
  },
};

import type { Prisma, SellerOrderStatus } from '@prisma/client';
import prisma from '../config/database.js';
import { PayoutAccountInput, UpdateSellerProfileInput } from '../utils/validators.js';
import { ApiError } from '../middleware/error.middleware.js';
import { releaseSellerEarnings, syncOrderProgress } from './seller-order.service.js';
import { RETURN_WINDOW_DAYS } from './return.service.js';
import { emailService } from './email.service.js';
import { confirmOwner } from './account.service.js';
import { isOwnStorageUrl } from './auth.service.js';
import { clearAllProductCaches } from './product.service.js';
import { config } from '../config/env.js';
import { paystackService } from './paystack.service.js';
import { compareNames } from '../utils/name-match.js';
import { lowStock, OUT_OF_STOCK, UNPAID_ORDER_STATUSES } from '../utils/seller-sales.js';


/** Hours payouts wait after the payout account changes. */
export const PAYOUT_ACCOUNT_HOLD_HOURS = 24;

/** When payouts to the current account may be requested again; null if they already may. */
export function payoutsAllowedFrom(changedAt: Date | null | undefined, now = new Date()): Date | null {
  if (!changedAt) return null;
  const from = new Date(changedAt.getTime() + PAYOUT_ACCOUNT_HOLD_HOURS * 3600_000);
  return from > now ? from : null;
}

/** Whether Paystack confirmed the payout number is registered to the name given. */
export function payoutAccountVerified(profile: { mobileMoneyName: string | null; mobileMoneyVerifiedName: string | null }): boolean {
  return !!profile.mobileMoneyName && !!profile.mobileMoneyVerifiedName
    && compareNames(profile.mobileMoneyName, profile.mobileMoneyVerifiedName) === 'match';
}

export const SELLER_PRODUCT_FILTERS = ['active', 'inactive', 'out_of_stock', 'low_stock'] as const;
export type SellerProductFilter = (typeof SELLER_PRODUCT_FILTERS)[number];

export class SellerService {
  
  /**
   * Get seller profile by User ID
   */
  async getProfileByUserId(userId: string) {
    return await prisma.sellerProfile.findUnique({
      where: { userId },
      include: {
        wallet: true,
      }
    });
  }

  /** Update the seller's own store. */
  async updateProfile(userId: string, data: UpdateSellerProfileInput) {
    const profile = await this.getProfileByUserId(userId);
    if (!profile) throw new ApiError(404, 'Seller profile not found');

    if (data.businessName && data.businessName.toLowerCase() !== profile.businessName.toLowerCase()) {
      const taken = await prisma.sellerProfile.findFirst({
        where: { id: { not: profile.id }, businessName: { equals: data.businessName, mode: 'insensitive' } },
        select: { id: true },
      });
      if (taken) throw new ApiError(400, 'Another store already uses this name. Please choose a different one.');
    }
    for (const field of ['logoUrl', 'bannerUrl'] as const) {
      const url = data[field];
      if (url && url !== profile[field] && !isOwnStorageUrl(url)) {
        throw new ApiError(400, 'Store pictures must be uploaded through the app.');
      }
    }

    const updated = await prisma.sellerProfile.update({ where: { userId }, data });
    // Product pages are cached with their store's name, logo and state.
    if (['businessName', 'logoUrl', 'ghanaRegion', 'businessAddress', 'isPaused'].some((key) => key in data)) {
      await clearAllProductCaches();
    }
    return updated;
  }

  /**
   * Change where payouts go. Someone else on a signed-in phone could otherwise
   * redirect the money, so the owner confirms it and always gets an email.
   */
  async updatePayoutAccount(userId: string, account: Omit<PayoutAccountInput, 'password' | 'googleCredential'>, proof: { password?: string; googleEmail?: string }) {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, firstName: true, password: true },
    });
    await confirmOwner(user, proof);

    // Ask the network who the number belongs to (after the owner check, so it
    // can't be used to look up strangers' names). The registered name is never
    // shown in the error: only that the typed one doesn't match.
    const registeredName = await paystackService.resolveMobileMoneyName(account.mobileMoneyNumber, account.mobileMoneyProvider);
    if (registeredName && compareNames(account.mobileMoneyName, registeredName) === 'mismatch') {
      throw new ApiError(
        400,
        "That name doesn't match the name this number is registered to. Enter the name exactly as the network has it, or use a number registered in your name.",
      );
    }

    const current = await prisma.sellerProfile.findUnique({
      where: { userId },
      select: { mobileMoneyNumber: true, mobileMoneyProvider: true },
    });
    const changed =
      current?.mobileMoneyNumber !== account.mobileMoneyNumber || current?.mobileMoneyProvider !== account.mobileMoneyProvider;
    const updated = await prisma.sellerProfile.update({
      where: { userId },
      data: {
        ...account,
        mobileMoneyVerifiedName: registeredName,
        // A new number waits a day before payouts, so a stolen login can't empty the wallet at once
        ...(changed && { payoutAccountChangedAt: new Date() }),
      },
    });
    const holdNote = changed
      ? ` Payouts to it can be requested from ${payoutsAllowedFrom(updated.payoutAccountChangedAt)!.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Accra' })}.`
      : '';
    emailService
      .sendShopperUpdateEmail({
        to: user.email,
        name: user.firstName,
        heading: 'Your payout account was changed',
        message: `Payouts for ${updated.businessName} now go to the mobile money number ending in ${account.mobileMoneyNumber.slice(-4)}.${holdNote} If this wasn't you, change your password and contact us right away.`,
        buttonText: 'View payout settings',
        url: `${config.frontendUrl}/seller/dashboard/settings?tab=payouts`,
      })
      .catch((error) => console.error('[seller] Payout account email not sent:', error));
    return updated;
  }

  /**
   * The seller's part of customer orders, newest first.
   * Orders the customer hasn't paid for yet are marked, and left out of the
   * "PENDING" list: there is nothing to do for them.
   */
  async getSellerOrders(
    sellerId: string,
    { page, limit, status, search }: { page: number; limit: number; status?: SellerOrderStatus; search?: string },
  ) {
    const where: Prisma.SellerOrderWhereInput = {
      sellerId,
      status,
      order: {
        ...(status === 'PENDING' ? { status: { notIn: UNPAID_ORDER_STATUSES } } : {}),
        ...(search
          ? {
              OR: [
                { orderNumber: { contains: search, mode: 'insensitive' } },
                { shippingFullName: { contains: search, mode: 'insensitive' } },
                { shippingPhone: { contains: search } },
              ],
            }
          : {}),
      },
    };

    const [orders, total] = await Promise.all([
      prisma.sellerOrder.findMany({
        where,
        include: {
          items: true,
          order: {
            select: {
              orderNumber: true,
              status: true,
              shippingFullName: true,
              shippingPhone: true,
              shippingStreetAddress: true,
              shippingArea: true,
              shippingCity: true,
              shippingRegion: true,
              shippingGpsAddress: true,
              payment: { select: { method: true } },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.sellerOrder.count({ where }),
    ]);

    return {
      orders: orders.map(({ order, ...part }) => ({
        id: part.id,
        orderNumber: order.orderNumber,
        status: part.status,
        awaitingPayment: part.status === 'PENDING' && UNPAID_ORDER_STATUSES.includes(order.status),
        payOnDelivery: order.payment?.method === 'CASH_ON_DELIVERY',
        createdAt: part.createdAt,
        shippedAt: part.shippedAt,
        deliveredAt: part.deliveredAt,
        totalAmount: part.totalInPesewas,
        deliveryFee: part.shippingFeeInPesewas,
        discount: part.discountInPesewas,
        platformFee: part.platformFeeInPesewas,
        earnings: part.payoutAmountInPesewas,
        shippingMethod: part.shippingMethod,
        trackingNumber: part.trackingNumber,
        trackingUrl: part.trackingUrl,
        address: {
          fullName: order.shippingFullName,
          phone: order.shippingPhone,
          streetAddress: order.shippingStreetAddress,
          area: order.shippingArea,
          city: order.shippingCity,
          region: order.shippingRegion,
          gpsAddress: order.shippingGpsAddress,
        },
        items: part.items.map((item) => ({
          id: item.id,
          quantity: item.quantity,
          returnedQuantity: item.returnedQuantity,
          price: item.unitPriceInPesewas,
          variantName: item.variantName,
          sku: item.productSku,
          product: {
            name: item.productName,
            images: item.productImage ? [item.productImage] : [],
          },
        })),
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }

  /**
   * Update Seller Order Status
   */
  async updateOrderStatus(
    userId: string,
    orderId: string,
    status: string,
    shipping: { shippingMethod?: string; trackingNumber?: string; trackingUrl?: string } = {},
  ) {
    const profile = await this.getProfileByUserId(userId);
    if (!profile) throw new ApiError(404, 'Seller profile not found');

    if (status === 'CANCELLED' || status === 'REFUNDED') {
      throw new ApiError(
        400,
        'Use the Cancel or Refund action on the order, so the customer gets their money back and stock is updated.',
      );
    }
    // Fulfilment only moves forward, one step at a time.
    const NEXT: Record<string, string> = { PENDING: 'PROCESSING', PROCESSING: 'SHIPPED', SHIPPED: 'DELIVERED' };
    if (!Object.values(NEXT).includes(status)) {
      throw new ApiError(400, 'Invalid order status');
    }

    const order = await prisma.sellerOrder.findUnique({
      where: { id: orderId },
      include: { order: { select: { status: true } } },
    });

    if (!order || order.sellerId !== profile.id) {
      throw new ApiError(404, 'Order not found');
    }

    if (order.status === status) {
      return order; // No change needed
    }
    if (NEXT[order.status] !== status) {
      throw new ApiError(409, `A ${order.status.toLowerCase()} order can't be marked ${status.toLowerCase()}.`);
    }
    if (UNPAID_ORDER_STATUSES.includes(order.order.status)) {
      throw new ApiError(409, "The customer hasn't paid for this order yet.");
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Guarded on the current status, so a double click can't apply it twice
      // (and release the seller's earnings twice on DELIVERED).
      const { count } = await tx.sellerOrder.updateMany({
        where: { id: orderId, status: order.status },
        data: {
          status: status as any,
          ...(status === 'SHIPPED'
            ? {
                shippedAt: new Date(),
                shippingMethod: shipping.shippingMethod || null,
                trackingNumber: shipping.trackingNumber || null,
                trackingUrl: shipping.trackingUrl || null,
              }
            : {}),
          ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
        },
      });
      if (count === 0) {
        throw new ApiError(409, 'This order was just updated. Refresh the page and try again.');
      }
      const updatedOrder = await tx.sellerOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: { order: true, items: { select: { productName: true, quantity: true } } }
      });

      // Settle the seller's wallet for this delivery (pending → available,
      // or the platform fee for a cash-on-delivery order).
      if (status === 'DELIVERED') {
        await releaseSellerEarnings(tx, updatedOrder, updatedOrder.order.orderNumber);
      }

      await syncOrderProgress(tx, updatedOrder.orderId);

      if (status === 'SHIPPED' || status === 'DELIVERED') {
        const { orderNumber } = updatedOrder.order;
        const tracking = updatedOrder.trackingNumber ? ` Tracking number: ${updatedOrder.trackingNumber}.` : '';
        await tx.notification.create({
          data: {
            userId: updatedOrder.order.userId,
            type: 'ORDER',
            title: status === 'SHIPPED' ? `Order #${orderNumber} is on its way` : `Order #${orderNumber} was delivered`,
            message:
              status === 'SHIPPED'
                ? `${profile.businessName} has shipped your items.${tracking}`
                : `Your items from ${profile.businessName} were delivered. You can review them now, or ask for a return within ${RETURN_WINDOW_DAYS} days.`,
            linkUrl: `/account/orders/${updatedOrder.orderId}`,
          },
        });
      }

      return updatedOrder;
    });

    // The status is saved either way; a mail problem must not undo it.
    this.emailBuyerAboutDelivery(updated, profile.businessName).catch((error) =>
      console.error('[seller] Delivery email not sent:', error),
    );
    return updated;
  }

  private async emailBuyerAboutDelivery(
    part: Prisma.SellerOrderGetPayload<{
      include: { order: true; items: { select: { productName: true; quantity: true } } };
    }>,
    sellerName: string,
  ) {
    const common = {
      to: part.order.customerEmail,
      customerName: part.order.shippingFullName,
      orderNumber: part.order.orderNumber,
      sellerName,
    };
    if (part.status === 'SHIPPED') {
      await emailService.sendOrderShippedEmail({
        ...common,
        items: part.items.map((item) => ({ name: item.productName, quantity: item.quantity })),
        shippingMethod: part.shippingMethod ?? undefined,
        trackingNumber: part.trackingNumber ?? undefined,
        trackingUrl: part.trackingUrl ?? undefined,
      });
    } else if (part.status === 'DELIVERED') {
      await emailService.sendOrderDeliveredEmail({
        ...common,
        totalAmount: (part.totalInPesewas / 100).toFixed(2),
        deliveredDate: (part.deliveredAt ?? new Date()).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'Africa/Accra' }),
      });
    }
  }

  /** The seller's own products, hidden ones included, newest first. */
  async getSellerProducts(
    sellerId: string,
    { page, limit, search, status }: { page: number; limit: number; search?: string; status?: SellerProductFilter },
  ) {
    const byStatus: Record<SellerProductFilter, () => Prisma.ProductWhereInput> = {
      active: () => ({ isActive: true }),
      inactive: () => ({ isActive: false }),
      out_of_stock: () => ({ isActive: true, ...OUT_OF_STOCK }),
      low_stock: () => ({ isActive: true, ...lowStock(), NOT: OUT_OF_STOCK }),
    };
    const where: Prisma.ProductWhereInput = {
      sellerId,
      // Each in its own group: both can hold an OR of their own.
      AND: [
        status ? byStatus[status]() : {},
        search
          ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { sku: { contains: search, mode: 'insensitive' } }] }
          : {},
      ],
    };

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          category: { select: { name: true } },
          images: { take: 1, orderBy: { sortOrder: 'asc' } },
          variants: { select: { id: true, name: true, stockQuantity: true }, orderBy: { createdAt: 'asc' } },
        },
      }),
      prisma.product.count({ where }),
    ]);

    return {
      products: products.map((p) => ({ ...p, image: p.images[0]?.url ?? null })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }

  /** One of the seller's own products, straight from the database, for editing. */
  async getSellerProduct(sellerId: string, id: string) {
    const product = await prisma.product.findFirst({
      where: { id, sellerId },
      include: {
        category: { include: { parent: { select: { id: true, name: true } } } },
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!product) throw new ApiError(404, 'Product not found.');
    return { ...product, image: product.images[0]?.url ?? null };
  }

  /** The wallet's balances, and what moved in and out of it, newest first. Amounts in cedis. */
  async getSellerWallet(sellerId: string, { page, limit }: { page: number; limit: number }) {
    const wallet = await prisma.sellerWallet.upsert({ where: { sellerId }, create: { sellerId }, update: {} });

    const where = { walletId: wallet.id };
    const [entries, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.transaction.count({ where }),
    ]);

    // Sales are recorded after the platform fee, and an online order also gets a
    // line that only states that fee. It shares the sale's reference; a fee that
    // really is charged (cash orders) doesn't.
    const feeReferences = entries.flatMap((t) => (t.type === 'COMMISSION' && t.referenceId ? [t.referenceId] : []));
    const sales = feeReferences.length
      ? await prisma.transaction.findMany({
          where: { walletId: wallet.id, type: 'SALE', referenceId: { in: feeReferences } },
          select: { referenceId: true },
        })
      : [];
    const alreadyTaken = new Set(sales.map((sale) => sale.referenceId));

    return {
      wallet: {
        currentBalance: wallet.currentBalance / 100,
        pendingBalance: wallet.pendingBalance / 100,
        totalEarned: wallet.totalEarned / 100,
        totalWithdrawn: wallet.totalWithdrawn / 100,
      },
      history: entries.map((t) => ({
        id: t.id,
        type: t.type,
        amount: t.amount / 100,
        description: t.description,
        /** false: for information, or moved from "on hold" to "available" */
        changesTotal: t.type !== 'SALE_CLEARED' && !(t.type === 'COMMISSION' && alreadyTaken.has(t.referenceId)),
        createdAt: t.createdAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }
}

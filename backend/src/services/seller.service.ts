import type { Prisma } from '@prisma/client';
import prisma from '../config/database.js';
import { PayoutAccountInput, UpdateSellerProfileInput } from '../utils/validators.js';
import { ApiError } from '../middleware/error.middleware.js';
import { releaseSellerEarnings, syncOrderProgress } from './seller-order.service.js';
import { RETURN_WINDOW_DAYS } from './return.service.js';
import { reviewService } from './review.service.js';
import { emailService } from './email.service.js';
import { confirmOwner } from './account.service.js';
import { isOwnStorageUrl } from './auth.service.js';
import { clearAllProductCaches } from './product.service.js';
import { config } from '../config/env.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';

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

  /** What shoppers may see of a store: no payout account, identity papers, fees or contact details. */
  async getProfileBySlug(slug: string) {
    return await prisma.sellerProfile.findUnique({
      where: { slug, isActive: true },
      select: {
        id: true, businessName: true, slug: true, description: true, logoUrl: true, bannerUrl: true, ghanaRegion: true,
        isVerified: true, website: true, instagram: true, facebook: true, twitter: true,
        isPaused: true, pauseMessage: true, createdAt: true,
        _count: { select: { products: { where: VISIBLE_PRODUCT }, reviews: true } },
      },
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

    const updated = await prisma.sellerProfile.update({ where: { userId }, data: account });
    emailService
      .sendShopperUpdateEmail({
        to: user.email,
        name: user.firstName,
        heading: 'Your payout account was changed',
        message: `Payouts for ${updated.businessName} now go to the mobile money number ending in ${account.mobileMoneyNumber.slice(-4)}. If this wasn't you, change your password and contact us right away.`,
        buttonText: 'View payout settings',
        url: `${config.frontendUrl}/seller/dashboard/settings?tab=payouts`,
      })
      .catch((error) => console.error('[seller] Payout account email not sent:', error));
    return updated;
  }

  /**
   * Get Seller Dashboard Stats
   */
  async getDashboardStats(userId: string) {
    const profile = await this.getProfileByUserId(userId);
    if (!profile) throw new ApiError(404, 'Seller profile not found');

    const sellerId = profile.id;
    const startOfToday = new Date();
    startOfToday.setHours(0,0,0,0);

    const [
      totalOrders,
      ordersToday,
      totalRevenue,
      pendingOrders,
      lowStockProducts,
      activeProducts,
      storeRating,
      recentOrdersDb
    ] = await Promise.all([
      prisma.sellerOrder.count({ where: { sellerId } }),
      prisma.sellerOrder.count({ 
        where: { sellerId, createdAt: { gte: startOfToday } } 
      }),
      prisma.sellerOrder.aggregate({
        where: { sellerId, status: { in: ['PROCESSING', 'SHIPPED', 'DELIVERED'] } },
        _sum: { subtotalInPesewas: true }
      }),
      prisma.sellerOrder.count({ where: { sellerId, status: { in: ['PENDING'] } } }),
      prisma.product.count({
        where: {
          sellerId,
          trackInventory: true,
          stockQuantity: { lte: 5 } // Hardcoded low stock for now
        }
      }),
      prisma.product.count({
        where: { sellerId, isActive: true }
      }),
      reviewService.storeRating(sellerId),
      prisma.sellerOrder.findMany({
        where: { sellerId },
        include: {
          order: { select: { orderNumber: true } },
          items: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      })
    ]);

    return {
      stats: {
        totalSales: totalRevenue._sum.subtotalInPesewas || 0, // returned directly in pesewas
        salesGrowth: 0, // placeholder
        totalOrders,
        ordersGrowth: 0, // placeholder
        activeProducts,
        productsGrowth: 0, // placeholder
        rating: storeRating.averageRating,
        ratingCount: storeRating.totalReviews,
      },
      recentOrders: recentOrdersDb.map(o => ({
        id: o.id,
        orderNumber: o.order.orderNumber,
        status: o.status,
        createdAt: o.createdAt,
        totalAmount: o.totalInPesewas,
        items: o.items.map(item => ({
           id: item.id,
           quantity: item.quantity,
           price: item.unitPriceInPesewas,
        })),
      })),
      salesChart: [
        { name: 'Mon', sales: 0 },
        { name: 'Tue', sales: 0 },
        { name: 'Wed', sales: 0 },
        { name: 'Thu', sales: 0 },
        { name: 'Fri', sales: 0 },
        { name: 'Sat', sales: 0 },
        { name: 'Sun', sales: 0 },
      ]
    };
  }

  /**
   * Get Seller Orders
   */
  async getSellerOrders(userId: string, page: number, limit: number, status?: string) {
    const profile = await this.getProfileByUserId(userId);
    if (!profile) throw new ApiError(404, 'Seller profile not found');

    const where: any = { sellerId: profile.id };
    if (status) where.status = status as any;

    const [orders, total] = await Promise.all([
      prisma.sellerOrder.findMany({
        where,
        include: {
          items: true,
          order: {
            select: {
              orderNumber: true,
              shippingFullName: true,
              shippingPhone: true,
              shippingStreetAddress: true,
              shippingCity: true,
              shippingRegion: true,
              createdAt: true,
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.sellerOrder.count({ where }),
    ]);

    return {
      orders: orders.map(o => ({
        id: o.id,
        orderNumber: o.order.orderNumber,
        status: o.status,
        createdAt: o.createdAt,
        totalAmount: o.totalInPesewas,
        deliveryFee: o.shippingFeeInPesewas,
        discount: o.discountInPesewas,
        shippingMethod: o.shippingMethod,
        trackingNumber: o.trackingNumber,
        trackingUrl: o.trackingUrl,
        address: {
          fullName: o.order.shippingFullName,
          phone: o.order.shippingPhone,
          streetAddress: o.order.shippingStreetAddress,
          city: o.order.shippingCity,
          region: o.order.shippingRegion,
        },
        items: o.items.map(item => ({
          id: item.id,
          quantity: item.quantity,
          returnedQuantity: item.returnedQuantity,
          price: item.unitPriceInPesewas,
          product: {
            name: item.productName,
            images: item.productImage ? [item.productImage] : [],
          }
        })),
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      }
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
    if (['PENDING', 'PAYMENT_PENDING', 'FAILED'].includes(order.order.status)) {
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

  /**
   * Get Seller Products
   */
  async getSellerProducts(sellerId: string, params: { page: number; limit: number; search?: string; status?: string }) {
    const { page, limit, search, status } = params;
    const skip = (page - 1) * limit;

    const where: any = { sellerId };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status) {
      if (status === 'active') where.isActive = true;
      if (status === 'inactive') where.isActive = false;
      if (status === 'out_of_stock') {
        where.OR = [
            { trackInventory: true, stockQuantity: 0, allowBackorder: false }
        ]
      }
    }

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          category: { select: { name: true } },
          images: { take: 1, orderBy: { isPrimary: 'desc' } }
        }
      }),
      prisma.product.count({ where }),
    ]);

    return {
      products: products.map(p => ({
        ...p,
        priceInCedis: p.priceInPesewas / 100,
        image: p.images[0]?.url || null,
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      }
    };
  }

  /**
   * Get Seller Wallet & History
   */
  async getSellerWallet(userId: string) {
    const profile = await this.getProfileByUserId(userId);
    if (!profile) throw new ApiError(404, 'Seller profile not found');

    // Ensure wallet exists
    let wallet = await prisma.sellerWallet.findUnique({
      where: { sellerId: profile.id },
      include: {
        transactions: {
          take: 20,
          orderBy: { createdAt: 'desc' },
        }
      }
    });

    if (!wallet) {
      wallet = await prisma.sellerWallet.create({
        data: { sellerId: profile.id },
        include: { transactions: true }
      });
    }

    // Format transactions
    const history = wallet.transactions.map(t => ({
      id: t.id,
      type: t.type,
      amount: t.amount / 100, // Convert to main unit
      description: t.description,
      status: 'COMPLETED',
      createdAt: t.createdAt,
    }));

    return {
      wallet: {
        currentBalance: wallet.currentBalance / 100,
        pendingBalance: wallet.pendingBalance / 100,
        totalEarned: wallet.totalEarned / 100,
        totalWithdrawn: wallet.totalWithdrawn / 100,
      },
      history
    };
  }
}

import prisma from '../config/database.js';
import { config } from '../config/env.js';
import { CreateSellerProfileInput, UpdateSellerProfileInput } from '../utils/validators.js';
import { ApiError } from '../middleware/error.middleware.js';
import { paystackService } from './paystack.service.js';
import { releaseSellerEarnings } from './seller-order.service.js';

export class SellerService {
  
  /**
   * Create a new seller profile for a user
   */
  async createProfile(userId: string, data: CreateSellerProfileInput) {
    // Check if user already has a profile
    const existing = await prisma.sellerProfile.findUnique({
      where: { userId },
    });

    if (existing) {
      throw new ApiError(400, 'User already has a seller profile');
    }

    // Check if slug is taken
    const slugTaken = await prisma.sellerProfile.findUnique({
      where: { slug: data.slug },
    });

    if (slugTaken) {
      throw new ApiError(400, 'Shop URL (slug) is already taken. Please choose another.');
    }

    // Create profile
    // Also create a SellerWallet for them
    return await prisma.$transaction(async (tx) => {
      const profile = await tx.sellerProfile.create({
        data: {
          userId,
          ...data,
          wallet: {
            create: {
              currentBalance: 0,
              pendingBalance: 0,
            }
          }
        },
        include: {
          wallet: true,
        }
      });

      // Update user role to SELLER if not already
      await tx.user.update({
        where: { id: userId },
        data: { role: 'SELLER' },
      });

      return profile;
    });
  }

  /**
   * Approve a seller profile
   */
  async approveProfile(sellerId: string) {
    return prisma.sellerProfile.update({
      where: { id: sellerId },
      data: { isVerified: true, verifiedAt: new Date() },
    });
  }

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

  /**
   * Get seller profile by Slug (Public View)
   */
  async getProfileBySlug(slug: string) {
    return await prisma.sellerProfile.findUnique({
      where: { slug },
      include: {
        _count: {
          select: { products: true, reviews: true }
        }
      }
    });
  }

  /**
   * Update seller profile
   */
  async updateProfile(userId: string, data: UpdateSellerProfileInput) {
    const profile = await this.getProfileByUserId(userId);
    if (!profile) throw new ApiError(404, 'Seller profile not found');

    if (data.slug && data.slug !== profile.slug) {
      const slugTaken = await prisma.sellerProfile.findUnique({
        where: { slug: data.slug },
      });
      if (slugTaken) throw new ApiError(400, 'Slug taken');
    }

    return await prisma.sellerProfile.update({
      where: { userId },
      data,
    });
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
        rating: 0, // placeholder until reviews implemented
        ratingCount: 0, // placeholder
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
  async updateOrderStatus(userId: string, orderId: string, status: string) {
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

    return await prisma.$transaction(async (tx) => {
      // Guarded on the current status, so a double click can't apply it twice
      // (and release the seller's earnings twice on DELIVERED).
      const { count } = await tx.sellerOrder.updateMany({
        where: { id: orderId, status: order.status },
        data: {
          status: status as any,
          ...(status === 'SHIPPED' ? { shippedAt: new Date() } : {}),
          ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
        },
      });
      if (count === 0) {
        throw new ApiError(409, 'This order was just updated. Refresh the page and try again.');
      }
      const updatedOrder = await tx.sellerOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: { order: true }
      });

      // Settle the seller's wallet for this delivery (pending → available,
      // or the platform fee for a cash-on-delivery order).
      if (status === 'DELIVERED') {
        await releaseSellerEarnings(tx, updatedOrder, updatedOrder.order.orderNumber);
      }

      return updatedOrder;
    });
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

  /**
   * Request Payout
   */
  async requestPayout(userId: string, amount: number, provider: string) {
    const profile = await this.getProfileByUserId(userId);
    if (!profile) throw new ApiError(404, 'Seller profile not found');

    const amountInPesewas = Math.round(amount * 100);

    // Initial check outside transaction
    const walletCheck = await prisma.sellerWallet.findUnique({ where: { sellerId: profile.id } });
    if (!walletCheck) throw new ApiError(404, 'Wallet not found');

    if (walletCheck.currentBalance < amountInPesewas) {
      throw new ApiError(400, 'Insufficient balance');
    }

    // Step 1: Create Paystack transfer recipient
    const bankCode = paystackService.getMomoProviderCode(provider);
    const recipient = await paystackService.createTransferRecipient({
      name: profile.businessName,
      accountNumber: profile.mobileMoneyNumber || '0000000000',
      bankCode,
      type: 'mobile_money',
    });

    // Step 2: Initiate the transfer
    const transfer = await paystackService.initiateTransfer({
      amountInPesewas,
      recipientCode: recipient.recipientCode,
      reason: `${config.appName} seller payout for ${profile.businessName}`,
    });

    // Step 3: Execute DB transaction to record the payout and debit
    return await prisma.$transaction(async (tx) => {
      const wallet = await tx.sellerWallet.findUnique({ where: { sellerId: profile.id } });
      if (!wallet || wallet.currentBalance < amountInPesewas) {
        throw new ApiError(400, 'Insufficient balance during transaction');
      }

      // Create Payout Request
      const payout = await tx.payout.create({
        data: {
          sellerId: profile.id,
          amount: amountInPesewas,
          status: 'PROCESSING',
          destinationType: 'MOMO',
          destinationNetwork: provider,
          destinationNumber: profile.mobileMoneyNumber || 'N/A',
          destinationName: profile.businessName,
          transactionReference: transfer.transferCode,
          processedAt: new Date(),
        }
      });

      // Deduct from Wallet
      const balanceBefore = wallet.currentBalance;
      const balanceAfter = wallet.currentBalance - amountInPesewas;

      await tx.sellerWallet.update({
        where: { id: wallet.id },
        data: { 
          currentBalance: balanceAfter,
          totalWithdrawn: { increment: amountInPesewas }
        }
      });

      // Create Transaction Record
      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          type: 'PAYOUT',
          amount: -amountInPesewas,
          balanceBefore,
          balanceAfter,
          description: `Payout Request to ${provider}`,
          referenceId: payout.id,
        }
      });

      return payout;
    });
  }
}

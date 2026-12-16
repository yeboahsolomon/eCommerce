import type { Request } from 'express';
import type { OrderStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { logAdminActivity } from './admin-activity.service.js';
import { FLAGGED_ORDERS } from './admin-notifications.service.js';
import { ApiError } from '../middleware/error.middleware.js';
import { releaseSellerEarnings } from './seller-order.service.js';

export class AdminOrderService {
  async getOrders(page: number = 1, limitValue: number = 20, status?: OrderStatus | 'FLAGGED', search?: string) {
    const limit = Math.min(limitValue, 100);
    const where: Prisma.OrderWhereInput = {};

    if (status === 'FLAGGED') Object.assign(where, FLAGGED_ORDERS);
    else if (status) where.status = status;
    if (search) {
      where.OR = [
        { orderNumber: { contains: search, mode: 'insensitive' } },
        { customerEmail: { contains: search, mode: 'insensitive' } },
        { shippingFullName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          totalInPesewas: true,
          shippingFullName: true,
          customerEmail: true,
          createdAt: true,
          internalRiskFlag: true,
          riskReason: true,
          _count: { select: { items: true } },
          payment: { select: { status: true, method: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.order.count({ where }),
    ]);

    return {
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalInCedis: o.totalInPesewas / 100,
        totalInPesewas: o.totalInPesewas,
        customerName: o.shippingFullName,
        customerEmail: o.customerEmail,
        itemCount: o._count.items,
        riskReason: o.internalRiskFlag ? o.riskReason || 'Flagged for review' : null,
        paymentStatus: o.payment?.status,
        paymentMethod: o.payment?.method,
        createdAt: o.createdAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }

  /** Everything about one order: buyer, delivery, payment, and each seller's part. */
  async getOrderDetail(orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        payment: {
          select: {
            id: true, method: true, status: true, amountInPesewas: true, gatewayProvider: true, gatewayReference: true,
            failureReason: true, confirmedAt: true,
            refunds: {
              select: { id: true, amountInPesewas: true, reason: true, status: true, createdAt: true },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
        sellerOrders: {
          include: {
            seller: { select: { id: true, businessName: true } },
            items: {
              select: {
                id: true, productId: true, productName: true, variantName: true, productImage: true,
                quantity: true, unitPriceInPesewas: true, totalPriceInPesewas: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        disputes: {
          select: { id: true, reason: true, status: true, createdAt: true, seller: { select: { businessName: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!order) throw new ApiError(404, 'Order not found');
    return order;
  }

  async updateOrderStatus(orderId: string, status: OrderStatus, notes: string | undefined, req: Request) {
    // Cancelling and refunding belong to the sellers (POST /api/seller/orders/:id/cancel
    // and /refund), which also refund the customer, take back the seller's
    // earnings and restore stock. Admins only move fulfilment along.
    if (status === 'CANCELLED' || status === 'REFUNDED') {
      throw new ApiError(400, 'Orders are cancelled or refunded by their sellers, from the seller dashboard.');
    }
    const validStatuses: OrderStatus[] = [
      'PENDING', 'PAYMENT_PENDING', 'CONFIRMED', 'PROCESSING',
      'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED',
    ];

    if (!validStatuses.includes(status)) {
      throw new ApiError(400, 'Invalid order status');
    }

    const current = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
    if (!current) throw new ApiError(404, 'Order not found');
    if (current.status === 'CANCELLED' || current.status === 'REFUNDED') {
      throw new ApiError(409, `This order was ${current.status.toLowerCase()} by its sellers and can't be changed.`);
    }

    const updateData: Prisma.OrderUpdateInput = { status };
    if (status === 'CONFIRMED') updateData.confirmedAt = new Date();
    if (notes) updateData.notes = notes;

    const order = await prisma.$transaction(async (tx) => {
      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: updateData,
        select: { id: true, orderNumber: true, status: true },
      });

      if (status === 'DELIVERED') {
        const sellerOrders = await tx.sellerOrder.findMany({
          // Parts a seller cancelled or refunded stay closed.
          where: { orderId, status: { in: ['PENDING', 'PROCESSING', 'SHIPPED'] } },
        });

        for (const sellerOrder of sellerOrders) {
          // Guarded, so a part the seller changed meanwhile isn't settled twice.
          const { count } = await tx.sellerOrder.updateMany({
            where: { id: sellerOrder.id, status: sellerOrder.status },
            data: { status: 'DELIVERED', deliveredAt: new Date() },
          });
          if (count === 0) continue;

          await releaseSellerEarnings(tx, sellerOrder, updatedOrder.orderNumber);
        }
      }

      return updatedOrder;
    });

    logAdminActivity({
      req,
      action: 'UPDATE_ORDER_STATUS',
      entityType: 'order',
      entityId: orderId,
      details: { oldStatus: current.status, newStatus: status, notes },
    });

    return order;
  }
}

export const adminOrderService = new AdminOrderService();

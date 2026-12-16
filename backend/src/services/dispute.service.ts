import { DisputeStatus, type OrderStatus, type Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';
import { SETTLED_PAYMENT_STATUSES } from './payment.service.js';

/** Nothing was bought yet (or ever), so there is nothing to dispute. */
const NOT_BOUGHT: OrderStatus[] = ['PENDING', 'PAYMENT_PENDING', 'FAILED'];
const UNSETTLED: DisputeStatus[] = ['OPEN', 'UNDER_REVIEW'];

const STATUS_MESSAGES: Record<DisputeStatus, string> = {
  OPEN: 'is open again.',
  UNDER_REVIEW: 'is being reviewed by our team.',
  RESOLVED_CUSTOMER: "was settled in the customer's favour.",
  RESOLVED_SELLER: "was settled in the seller's favour.",
  CLOSED: 'was closed.',
};

export const disputeService = {
  /** A buyer reports a problem with one seller's part of their order. */
  async open(userId: string, orderId: string, input: { sellerOrderId: string; reason: string; description: string }) {
    return prisma.$transaction(async (tx) => {
      // Hold the row, so sending the form twice can't open two disputes.
      await tx.$queryRaw`SELECT id FROM "SellerOrder" WHERE id = ${input.sellerOrderId} FOR UPDATE`;
      const sellerOrder = await tx.sellerOrder.findFirst({
        where: { id: input.sellerOrderId, orderId, order: { userId } },
        select: {
          sellerId: true,
          seller: { select: { userId: true } },
          order: { select: { orderNumber: true, status: true, payment: { select: { status: true } } } },
        },
      });
      if (!sellerOrder) throw new ApiError(404, 'Order not found');

      const { order, sellerId, seller } = sellerOrder;
      const paid = (SETTLED_PAYMENT_STATUSES as readonly string[]).includes(order.payment?.status ?? '');
      if (NOT_BOUGHT.includes(order.status) || (order.status === 'CANCELLED' && !paid)) {
        throw new ApiError(400, 'You can report a problem once the order has been confirmed.');
      }
      if (!sellerId || !seller) {
        throw new ApiError(400, 'These items were sold by GhanaMarket. Please contact support.');
      }
      if (await tx.dispute.findFirst({ where: { orderId, sellerId, status: { in: UNSETTLED } }, select: { id: true } })) {
        throw new ApiError(409, 'You have already reported a problem with these items. We are looking into it.');
      }

      const dispute = await tx.dispute.create({
        data: { orderId, userId, sellerId, reason: input.reason, description: input.description },
        select: { id: true, sellerId: true, reason: true, status: true, createdAt: true },
      });
      await tx.notification.create({
        data: {
          userId: seller.userId,
          type: 'ORDER',
          title: `A customer reported a problem with order #${order.orderNumber}`,
          message: `Reason: ${input.reason}. Our team will review it.`,
          linkUrl: '/seller/dashboard/orders',
        },
      });
      return dispute;
    });
  },

  /** An admin moves a dispute along; the buyer and the seller are both told. */
  async setStatus(id: string, status: DisputeStatus) {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.dispute.updateMany({ where: { id, status: { not: status } }, data: { status } });
      const dispute = await tx.dispute.findUnique({
        where: { id },
        include: { order: { select: { orderNumber: true } }, seller: { select: { userId: true } } },
      });
      if (!dispute) throw new ApiError(404, 'Dispute not found');
      const { order, seller, ...data } = dispute;
      if (count > 0) {
        const notice = {
          type: 'ORDER',
          title: `Update on order #${order.orderNumber}`,
          message: `The reported problem (${dispute.reason}) ${STATUS_MESSAGES[status]}`,
        } satisfies Partial<Prisma.NotificationCreateManyInput>;
        await tx.notification.createMany({
          data: [
            { ...notice, userId: dispute.userId, linkUrl: `/account/orders/${dispute.orderId}` },
            { ...notice, userId: seller.userId, linkUrl: '/seller/dashboard/orders' },
          ],
        });
      }
      return data;
    });
  },

  /** A shopper reports a listing to the admins. */
  async reportProduct(userId: string, productId: string, input: { reason: string; description?: string }) {
    const product = await prisma.product.findFirst({ where: { id: productId, ...VISIBLE_PRODUCT }, select: { id: true } });
    if (!product) throw new ApiError(404, 'Product not found');
    if (await prisma.flaggedProduct.findFirst({ where: { productId, userId, status: 'PENDING' }, select: { id: true } })) {
      throw new ApiError(409, 'You have already reported this product. We are looking into it.');
    }
    await prisma.flaggedProduct.create({
      data: { productId, userId, reason: input.reason, description: input.description || null },
    });
  },
};

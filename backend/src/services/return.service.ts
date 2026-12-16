import type { Prisma, ReturnStatus } from '@prisma/client';
import { prisma } from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';

/** Matches the returns policy page. */
export const RETURN_WINDOW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const OPEN_RETURN: ReturnStatus[] = ['REQUESTED', 'APPROVED'];

/** Units that can't be asked for again: still being handled, or declined. */
const HOLDS_UNITS: ReturnStatus[] = [...OPEN_RETURN, 'REJECTED'];

interface SoldPart {
  subtotalInPesewas: number;
  discountInPesewas: number;
  totalInPesewas: number;
  platformFeeInPesewas: number;
  payoutAmountInPesewas: number;
  items: { id: string; quantity: number; returnedQuantity: number; unitPriceInPesewas: number }[];
}

/**
 * What sending back `lines` is worth. The customer gets the price less those
 * items' share of any coupon. The delivery fee comes back only when nothing of
 * the seller's part is kept (`whole`).
 */
export function quoteReturn(part: SoldPart, lines: { orderItemId: string; quantity: number }[]) {
  const returning = new Map(lines.map((l) => [l.orderItemId, l.quantity]));
  const whole = part.items.every((i) => (returning.get(i.id) ?? 0) >= i.quantity - i.returnedQuantity);
  const goods = part.items.reduce((sum, i) => sum + i.unitPriceInPesewas * (returning.get(i.id) ?? 0), 0);
  const share = (amount: number) =>
    part.subtotalInPesewas > 0 ? Math.round((amount * goods) / part.subtotalInPesewas) : 0;

  return {
    whole,
    goods,
    refund: whole ? part.totalInPesewas : share(part.subtotalInPesewas - part.discountInPesewas),
    payout: whole ? part.payoutAmountInPesewas : share(part.payoutAmountInPesewas),
    fee: whole ? part.platformFeeInPesewas : share(part.platformFeeInPesewas),
  };
}

export const returnService = {
  /** A buyer asks to send back items from one seller's part of a delivered order. */
  async request(
    userId: string,
    orderId: string,
    input: { sellerOrderId: string; reason: string; details: string; items: { orderItemId: string; quantity: number }[] },
  ) {
    const { items, ...details } = input;
    const wanted = new Map<string, number>();
    for (const { orderItemId, quantity } of items) wanted.set(orderItemId, (wanted.get(orderItemId) ?? 0) + quantity);

    return prisma.$transaction(async (tx) => {
      // Hold the row, so sending the form twice can't open two requests.
      await tx.$queryRaw`SELECT id FROM "SellerOrder" WHERE id = ${input.sellerOrderId} FOR UPDATE`;
      const part = await tx.sellerOrder.findFirst({
        where: { id: input.sellerOrderId, orderId, order: { userId } },
        select: {
          status: true,
          deliveredAt: true,
          updatedAt: true,
          seller: { select: { userId: true } },
          order: { select: { orderNumber: true } },
          items: { select: { id: true, productName: true, quantity: true, returnedQuantity: true } },
          returnRequests: {
            where: { status: { in: HOLDS_UNITS } },
            select: { status: true, items: { select: { orderItemId: true, quantity: true } } },
          },
        },
      });
      if (!part) throw new ApiError(404, 'Order not found');
      if (part.status === 'REFUNDED') throw new ApiError(409, 'These items have already been refunded.');
      if (part.status !== 'DELIVERED') {
        throw new ApiError(400, 'You can ask for a return once the items have been delivered.');
      }
      const deliveredAt = part.deliveredAt ?? part.updatedAt;
      if (Date.now() - deliveredAt.getTime() > RETURN_WINDOW_DAYS * DAY_MS) {
        throw new ApiError(400, `Returns must be requested within ${RETURN_WINDOW_DAYS} days of delivery.`);
      }
      for (const [orderItemId, quantity] of wanted) {
        const item = part.items.find((i) => i.id === orderItemId);
        if (!item) throw new ApiError(400, "One of these items isn't in this order.");
        const held = part.returnRequests.flatMap((r) =>
          r.items.filter((i) => i.orderItemId === orderItemId).map((i) => ({ status: r.status, quantity: i.quantity })));
        const left = item.quantity - item.returnedQuantity - held.reduce((sum, h) => sum + h.quantity, 0);
        if (quantity <= left) continue;
        if (held.some((h) => h.status === 'REJECTED')) {
          throw new ApiError(409, `The seller declined a return of ${item.productName}. Report a problem with the order and our team will review it.`);
        }
        throw new ApiError(409, left > 0
          ? `You can still return ${left} of ${item.productName}.`
          : `You have already asked to return ${item.productName}.`);
      }

      const created = await tx.returnRequest.create({
        data: {
          ...details,
          userId,
          items: { create: [...wanted].map(([orderItemId, quantity]) => ({ orderItemId, quantity })) },
        },
      });
      await tx.notification.create({
        data: {
          userId: part.seller.userId,
          type: 'ORDER',
          title: `Return requested for order #${part.order.orderNumber}`,
          message: `Reason: ${input.reason}. Approve or decline it on your Returns page.`,
          linkUrl: '/seller/dashboard/returns',
        },
      });
      return created;
    });
  },

  /** The buyer changes their mind. */
  async cancel(userId: string, orderId: string, id: string) {
    const { count } = await prisma.returnRequest.updateMany({
      where: { id, userId, sellerOrder: { orderId }, status: { in: OPEN_RETURN } },
      data: { status: 'CANCELLED' },
    });
    if (count === 0) throw new ApiError(409, 'This return can no longer be cancelled.');
  },

  async listForSeller(sellerId: string, status: ReturnStatus | undefined, { page, limit }: { page: number; limit: number }) {
    const where: Prisma.ReturnRequestWhereInput = { sellerOrder: { sellerId }, ...(status ? { status } : {}) };
    const [rows, total] = await Promise.all([
      prisma.returnRequest.findMany({
        where,
        select: {
          id: true, reason: true, details: true, status: true, sellerNote: true, refundInPesewas: true, createdAt: true,
          items: { select: { orderItemId: true, quantity: true } },
          sellerOrder: {
            select: {
              id: true,
              status: true,
              subtotalInPesewas: true,
              discountInPesewas: true,
              totalInPesewas: true,
              platformFeeInPesewas: true,
              payoutAmountInPesewas: true,
              items: {
                select: {
                  id: true, productName: true, variantName: true, productImage: true,
                  quantity: true, returnedQuantity: true, unitPriceInPesewas: true,
                },
              },
              order: { select: { orderNumber: true, shippingFullName: true, shippingPhone: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.returnRequest.count({ where }),
    ]);
    const returns = rows.map(({ items, sellerOrder, refundInPesewas, ...request }) => ({
      ...request,
      /** What was refunded, or what will be while the request is open. */
      refundInPesewas: refundInPesewas ?? (OPEN_RETURN.includes(request.status) ? quoteReturn(sellerOrder, items).refund : null),
      order: sellerOrder.order,
      items: items.map(({ orderItemId, quantity }) => {
        const line = sellerOrder.items.find((i) => i.id === orderItemId)!;
        return { id: orderItemId, quantity, productName: line.productName, variantName: line.variantName, productImage: line.productImage };
      }),
    }));
    return { returns, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
  },

  /** The seller approves or declines. The refund itself is refundReturn in seller-order.service. */
  async answer(sellerId: string, id: string, status: 'APPROVED' | 'REJECTED', note: string) {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.returnRequest.updateMany({
        where: { id, sellerOrder: { sellerId }, status: 'REQUESTED' },
        data: { status, sellerNote: note },
      });
      const row = await tx.returnRequest.findFirst({
        where: { id, sellerOrder: { sellerId } },
        select: {
          id: true, status: true, userId: true,
          sellerOrder: { select: { orderId: true, order: { select: { orderNumber: true } }, seller: { select: { businessName: true } } } },
        },
      });
      if (!row) throw new ApiError(404, 'Return request not found');
      if (count === 0) throw new ApiError(409, 'This return has already been answered or cancelled.');

      const { order, seller, orderId } = row.sellerOrder;
      const approved = status === 'APPROVED';
      await tx.notification.create({
        data: {
          userId: row.userId,
          type: 'ORDER',
          title: `Your return for order #${order.orderNumber} was ${approved ? 'approved' : 'declined'}`,
          message: `${seller.businessName}: ${note}`,
          linkUrl: `/account/orders/${orderId}`,
        },
      });
      return { id: row.id, status: row.status };
    });
  },
};

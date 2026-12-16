import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';

type Tx = Prisma.TransactionClient;

/** Order statuses whose stock is still reserved but no money has been taken. */
const UNPAID_STATUSES = ['PENDING', 'PAYMENT_PENDING'] as const;

/**
 * Put back the stock an order reserved when it was created (or, with
 * sellerOrderId, only the stock of one seller's items; with lines, only those
 * order lines and quantities). Units already returned are left out.
 * Mirrors the decrement in order.service: variant stock for variant lines,
 * product stock otherwise, and only for products that track inventory.
 */
export async function restoreOrderStock(
  tx: Tx,
  orderId: string,
  notes: string,
  userId?: string | null,
  options: { sellerOrderId?: string; lines?: { orderItemId: string; quantity: number }[] } = {},
) {
  const items = await tx.orderItem.findMany({
    // One seller's part of the order, or the whole order.
    where: options.sellerOrderId ? { orderId, sellerOrderId: options.sellerOrderId } : { orderId },
    include: { product: true, variant: true },
  });

  for (const item of items) {
    if (!item.product?.trackInventory) continue;
    const quantity = options.lines
      ? options.lines.find((l) => l.orderItemId === item.id)?.quantity ?? 0
      : item.quantity - item.returnedQuantity;
    if (quantity <= 0) continue;

    let previousQuantity: number;
    let newQuantity: number;
    if (item.variantId && item.variant) {
      const updated = await tx.productVariant.update({
        where: { id: item.variantId },
        data: { stockQuantity: { increment: quantity } },
      });
      newQuantity = updated.stockQuantity;
    } else {
      const updated = await tx.product.update({
        where: { id: item.productId },
        data: { stockQuantity: { increment: quantity } },
      });
      newQuantity = updated.stockQuantity;
    }
    previousQuantity = newQuantity - quantity;

    await tx.inventoryLog.create({
      data: {
        productId: item.productId,
        action: 'RETURN',
        quantityChange: quantity,
        previousQuantity,
        newQuantity,
        orderId,
        userId: userId ?? null,
        notes: item.variantName ? `${notes} (variant: ${item.variantName})` : notes,
      },
    });
  }
}

/**
 * Move an unpaid order to a terminal status (FAILED or CANCELLED) and release
 * its stock, exactly once. The status change is guarded, so a webhook retry,
 * a duplicate callback, or a race with a successful payment cannot release
 * stock twice or undo a confirmed order.
 *
 * Returns true if this call made the transition.
 */
export async function closeUnpaidOrder(
  orderId: string,
  toStatus: 'FAILED' | 'CANCELLED',
  notes: string,
  options: { userId?: string | null; tx?: Tx } = {},
): Promise<boolean> {
  const run = async (tx: Tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: { in: [...UNPAID_STATUSES] } },
      data: { status: toStatus },
    });
    if (count === 0) return false;

    await tx.sellerOrder.updateMany({
      where: { orderId },
      data: { status: 'CANCELLED' },
    });
    await restoreOrderStock(tx, orderId, notes, options.userId);

    // Nothing was bought, so the coupon can be used again.
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { couponCode: true } });
    if (order?.couponCode) {
      await tx.coupon.updateMany({
        where: { code: order.couponCode, usageCount: { gt: 0 } },
        data: { usageCount: { decrement: 1 } },
      });
    }
    return true;
  };

  return options.tx ? run(options.tx) : prisma.$transaction(run);
}

/**
 * Record a failed payment and release the order's stock. A payment that has
 * already succeeded is never overwritten.
 */
export async function failPaymentAndReleaseStock(
  paymentId: string,
  orderId: string,
  data: { failureReason?: string; gatewayResponse?: any } = {},
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await tx.payment.updateMany({
      where: { id: paymentId, status: { in: ['PENDING', 'PROCESSING'] } },
      data: {
        status: 'FAILED',
        failedAt: new Date(),
        ...(data.failureReason ? { failureReason: data.failureReason } : {}),
        ...(data.gatewayResponse ? { gatewayResponse: data.gatewayResponse } : {}),
      },
    });
    return closeUnpaidOrder(orderId, 'FAILED', 'Payment failed', { tx });
  });
}

import { Prisma, SellerOrderStatus } from '@prisma/client';
import prisma from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { paystackService } from './paystack.service.js';
import { restoreOrderStock } from './order-stock.service.js';
import { OPEN_RETURN, quoteReturn } from './return.service.js';

type Tx = Prisma.TransactionClient;

export type SellerOrderCloseKind = 'CANCEL' | 'REFUND';

/** Where the customer's money went. */
export type SellerRefundOutcome =
  | 'ORIGINAL_PAYMENT' // refunded through Paystack to the card / wallet they paid with
  | 'MOBILE_MONEY' // sent to their mobile money number (direct MoMo or cash payments)
  | 'NONE'; // nothing had been paid yet (e.g. cash on delivery before delivery)

/** How the money is sent back. */
type RefundRoute =
  | { via: 'paystack-refund'; reference: string }
  | { via: 'momo-transfer'; phone: string; network: string; name: string }
  | { via: 'none' };

export interface CloseSellerOrderResult {
  sellerOrderId: string;
  status: SellerOrderStatus;
  orderStatus: string;
  refundedInPesewas: number;
  refund: SellerRefundOutcome;
  restocked: boolean;
}

/** What these amounts leave the seller owing the platform when the buyer paid them in cash. */
const cashSettlement = (p: { subtotalInPesewas: number; discountInPesewas: number; payoutAmountInPesewas: number }) =>
  p.subtotalInPesewas - p.discountInPesewas - p.payoutAmountInPesewas;

/** Cancel is for orders that haven't left the seller; refund is for shipped ones. */
const ALLOWED_FROM: Record<SellerOrderCloseKind, SellerOrderStatus[]> = {
  CANCEL: ['PENDING', 'PROCESSING'],
  REFUND: ['SHIPPED', 'DELIVERED'],
};

const PAID_STATUSES = ['SUCCESS', 'PARTIALLY_REFUNDED'];

function wrongStatusMessage(kind: SellerOrderCloseKind, status: SellerOrderStatus): string {
  if (status === 'CANCELLED' || status === 'REFUNDED') {
    return `This order is already ${status.toLowerCase()}.`;
  }
  return kind === 'CANCEL'
    ? 'This order has already shipped, so it can no longer be cancelled. Refund it instead.'
    : "This order hasn't shipped yet. Cancel it instead.";
}

/**
 * Take back `amount` of what the seller was paid for this part of the order,
 * undoing the wallet movements that happened: the SALE credit made when the
 * customer paid (pending balance) and, after delivery, the SALE_CLEARED move
 * into the withdrawable balance. The withdrawable balance may go negative if
 * the seller has already withdrawn the money; payouts then stay blocked until
 * new sales cover it.
 */
async function reverseSellerEarnings(
  tx: Tx,
  sellerOrder: { id: string; orderId: string; sellerId: string },
  amount: number,
  description: string,
) {
  if (amount <= 0) return;

  const wallet = await tx.sellerWallet.findUnique({ where: { sellerId: sellerOrder.sellerId } });
  if (!wallet) return;

  const [credited, cleared] = await Promise.all([
    // The payment webhook references the order, the payment callback the sub-order.
    tx.transaction.count({
      where: { walletId: wallet.id, type: 'SALE', referenceId: { in: [sellerOrder.id, sellerOrder.orderId] } },
    }),
    tx.transaction.count({
      where: { walletId: wallet.id, type: 'SALE_CLEARED', referenceId: sellerOrder.id },
    }),
  ]);
  if (!credited && !cleared) return;

  const data: Prisma.SellerWalletUpdateInput = {};
  if (cleared) data.currentBalance = { decrement: amount };
  if (credited && !cleared) data.pendingBalance = { decrement: amount };
  // Clearing took the amount out of pending; with no credit to undo, put it back.
  if (cleared && !credited) data.pendingBalance = { increment: amount };
  if (credited) data.totalEarned = { decrement: amount };

  await tx.sellerWallet.update({ where: { id: wallet.id }, data });

  const before = cleared ? wallet.currentBalance : wallet.pendingBalance;
  await tx.transaction.create({
    data: {
      walletId: wallet.id,
      type: 'REFUND',
      amount: -amount,
      balanceBefore: before,
      balanceAfter: before - amount,
      description,
      referenceId: sellerOrder.id,
    },
  });
}

/**
 * Cash on delivery: the seller collected the cash, and the platform fee was
 * charged to their wallet on delivery. The customer's refund is paid by the
 * platform, so the seller's wallet is charged the refund and the fee is given back.
 */
async function reverseCashSale(
  tx: Tx,
  sellerOrder: { id: string; sellerId: string },
  refundAmount: number,
  /** What delivery charged the seller for the refunded items (cashSettlement). */
  charged: number,
  description: string,
) {
  const wallet = await tx.sellerWallet.findUnique({ where: { sellerId: sellerOrder.sellerId } });
  if (!wallet) return;

  const feeCharged = await tx.transaction.count({
    where: { walletId: wallet.id, type: 'COMMISSION', referenceId: sellerOrder.id },
  });
  const feeBack = feeCharged ? charged : 0;

  await tx.sellerWallet.update({
    where: { id: wallet.id },
    data: { currentBalance: { decrement: refundAmount - feeBack } },
  });
  await tx.transaction.create({
    data: {
      walletId: wallet.id,
      type: 'REFUND',
      amount: -refundAmount,
      balanceBefore: wallet.currentBalance,
      balanceAfter: wallet.currentBalance - refundAmount,
      description,
      referenceId: sellerOrder.id,
    },
  });
  if (feeBack !== 0) {
    await tx.transaction.create({
      data: {
        walletId: wallet.id,
        type: 'COMMISSION',
        amount: feeBack,
        balanceBefore: wallet.currentBalance - refundAmount,
        balanceAfter: wallet.currentBalance - refundAmount + feeBack,
        description: `Platform fee returned: ${description}`,
        referenceId: sellerOrder.id,
      },
    });
  }
}

/**
 * When a seller's part is delivered, settle their wallet:
 *  - paid online: the earnings credited at payment move from pending to the
 *    withdrawable balance;
 *  - cash on delivery: the seller already holds the cash, so nothing is
 *    credited; the platform fee is charged to their wallet instead, less any
 *    coupon discount the platform pays for (the customer handed over less cash).
 * Call it once, right after the status change to DELIVERED is claimed.
 */
export async function releaseSellerEarnings(
  tx: Tx,
  sellerOrder: {
    id: string; orderId: string; sellerId: string;
    subtotalInPesewas: number; discountInPesewas: number; payoutAmountInPesewas: number; platformFeeInPesewas: number;
  },
  orderNumber: string,
) {
  const wallet = await tx.sellerWallet.findUnique({ where: { sellerId: sellerOrder.sellerId } });
  if (!wallet) return;

  const credited = await tx.transaction.count({
    where: { walletId: wallet.id, type: 'SALE', referenceId: { in: [sellerOrder.id, sellerOrder.orderId] } },
  });

  if (credited) {
    const amount = sellerOrder.payoutAmountInPesewas;
    if (amount <= 0) return;
    await tx.sellerWallet.update({
      where: { id: wallet.id },
      data: { pendingBalance: { decrement: amount }, currentBalance: { increment: amount } },
    });
    await tx.transaction.create({
      data: {
        walletId: wallet.id,
        type: 'SALE_CLEARED',
        amount,
        balanceBefore: wallet.currentBalance,
        balanceAfter: wallet.currentBalance + amount,
        description: `Payment cleared for delivered order #${orderNumber}`,
        referenceId: sellerOrder.id,
      },
    });
    return;
  }

  const payment = await tx.payment.findUnique({
    where: { orderId: sellerOrder.orderId },
    select: { method: true },
  });
  const fee = cashSettlement(sellerOrder);
  const couponPaidBack = sellerOrder.platformFeeInPesewas - fee;
  if (payment?.method !== 'CASH_ON_DELIVERY' || fee === 0) return;

  await tx.sellerWallet.update({
    where: { id: wallet.id },
    data: { currentBalance: { decrement: fee } },
  });
  await tx.transaction.create({
    data: {
      walletId: wallet.id,
      type: 'COMMISSION',
      amount: -fee,
      balanceBefore: wallet.currentBalance,
      balanceAfter: wallet.currentBalance - fee,
      description: `Platform fee for cash order #${orderNumber}${couponPaidBack ? `, less the ${formatCedis(couponPaidBack)} coupon` : ''}`,
      referenceId: sellerOrder.id,
    },
  });
}

/** Send the refund; returns the provider's reference. Throws if it wasn't accepted. */
async function sendRefund(route: RefundRoute, amount: number, orderNumber: string): Promise<string | null> {
  if (route.via === 'none') return null;
  if (route.via === 'paystack-refund') {
    const accepted = await paystackService.createRefund(route.reference, amount);
    if (!accepted) throw new Error('Paystack refused the refund');
    return route.reference;
  }
  const recipient = await paystackService.createTransferRecipient({
    name: route.name,
    accountNumber: route.phone,
    bankCode: paystackService.getMomoProviderCode(route.network),
    type: 'mobile_money',
  });
  const transfer = await paystackService.initiateTransfer({
    amountInPesewas: amount,
    recipientCode: recipient.recipientCode,
    reason: `Refund for order #${orderNumber}`,
    reference: paystackService.generateReference('REFUND'),
  });
  return transfer.reference;
}

function toLocalPhone(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return digits.startsWith('233') ? `0${digits.slice(3)}` : digits;
}

/** Order statuses a customer's order passes through while sellers fulfil it. */
const PROGRESS = ['CONFIRMED', 'PROCESSING', 'PARTIALLY_SHIPPED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;

/**
 * Move the customer's order forward to match its sellers' parts (cancelled and
 * refunded parts don't count). It never moves backwards, and unpaid or closed
 * orders are left alone.
 */
export async function syncOrderProgress(tx: Tx, orderId: string) {
  const parts = await tx.sellerOrder.findMany({ where: { orderId }, select: { status: true } });
  const open = parts.filter((p) => p.status !== 'CANCELLED' && p.status !== 'REFUNDED');
  if (open.length === 0) return;

  const shipped = open.filter((p) => p.status === 'SHIPPED' || p.status === 'DELIVERED').length;
  let target: (typeof PROGRESS)[number];
  if (open.every((p) => p.status === 'DELIVERED')) target = 'DELIVERED';
  else if (shipped === open.length) target = 'SHIPPED';
  else if (shipped > 0) target = 'PARTIALLY_SHIPPED';
  else if (open.some((p) => p.status === 'PROCESSING')) target = 'PROCESSING';
  else return;

  await tx.order.updateMany({
    where: { id: orderId, status: { in: PROGRESS.slice(0, PROGRESS.indexOf(target)) } },
    data: { status: target },
  });
}

/** Once every seller's part is closed, close the customer's order too. */
async function syncParentOrderStatus(tx: Tx, orderId: string): Promise<string> {
  const parts = await tx.sellerOrder.findMany({ where: { orderId }, select: { status: true } });
  const allClosed = parts.length > 0 && parts.every((p) => p.status === 'CANCELLED' || p.status === 'REFUNDED');

  if (!allClosed) {
    // The parts that are left may now all be shipped or delivered.
    await syncOrderProgress(tx, orderId);
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
    return order.status;
  }

  const status = parts.some((p) => p.status === 'REFUNDED') ? 'REFUNDED' : 'CANCELLED';
  await tx.order.update({
    where: { id: orderId },
    data: { status, ...(status === 'CANCELLED' ? { cancelledAt: new Date() } : {}) },
  });
  return status;
}

function formatCedis(pesewas: number) {
  return `₵${(pesewas / 100).toFixed(2)}`;
}

/**
 * A seller cancels (before shipping) or refunds (after shipping) their own
 * part of a customer order:
 *  - the customer gets back what they paid for this seller's part: through
 *    Paystack when paid there, otherwise to their mobile money number
 *    (direct MoMo payments, and cash on delivery once collected);
 *  - the seller's earnings for it are taken back out of their wallet;
 *  - stock goes back (always on cancel; on refund only if the seller says the
 *    items came back);
 *  - the customer is notified, and the whole order is closed when every
 *    seller's part is.
 *
 * With `returnId`, only the items of that approved return are refunded. The
 * seller's part then stays delivered, with its amounts lowered to what the
 * customer keeps; once nothing is kept, the whole part closes as above.
 *
 * The status change is claimed first, so a double click or two tabs can't
 * refund twice. If the payment provider refuses the refund, the claim is
 * released and nothing else changes.
 */
export async function closeSellerOrder(
  sellerProfileId: string,
  sellerOrderId: string,
  input: { kind: SellerOrderCloseKind; reason: string; restock?: boolean; returnId?: string },
  actorUserId: string,
): Promise<CloseSellerOrderResult> {
  const { kind } = input;
  const reason = input.reason.trim();
  const restock = kind === 'CANCEL' ? true : input.restock !== false;

  const sellerOrder = await prisma.sellerOrder.findUnique({
    where: { id: sellerOrderId },
    include: {
      order: { include: { payment: true } },
      seller: { select: { businessName: true } },
      items: { select: { id: true, productName: true, quantity: true, returnedQuantity: true, unitPriceInPesewas: true } },
    },
  });
  if (!sellerOrder || sellerOrder.sellerId !== sellerProfileId) {
    throw new ApiError(404, 'Order not found');
  }

  const fromStatus = sellerOrder.status;
  if (!ALLOWED_FROM[kind].includes(fromStatus)) {
    throw new ApiError(409, wrongStatusMessage(kind, fromStatus));
  }

  // Only some of the items, when refunding a return that doesn't cover everything.
  let partial: (ReturnType<typeof quoteReturn> & { lines: { orderItemId: string; quantity: number }[]; names: string }) | null = null;
  if (input.returnId) {
    const request = await prisma.returnRequest.findFirst({
      where: { id: input.returnId, sellerOrderId },
      select: { status: true, items: { select: { orderItemId: true, quantity: true } } },
    });
    if (request?.status !== 'APPROVED') throw new ApiError(409, "This return isn't waiting for a refund any more.");
    const quote = quoteReturn(sellerOrder, request.items);
    if (!quote.whole) {
      partial = {
        ...quote,
        lines: request.items,
        names: request.items
          .map((l) => `${l.quantity} × ${sellerOrder.items.find((i) => i.id === l.orderItemId)?.productName}`)
          .join(', '),
      };
    }
  }

  const { order } = sellerOrder;
  const payment = order.payment;
  const isCashOnDelivery = payment?.method === 'CASH_ON_DELIVERY';
  const paid = !isCashOnDelivery && !!payment && PAID_STATUSES.includes(payment.status);
  // Cash on delivery is paid to the seller when this part is delivered.
  const cashCollected = isCashOnDelivery && fromStatus === 'DELIVERED';

  if (!paid && !isCashOnDelivery) {
    throw new ApiError(
      409,
      "The customer hasn't finished paying for this order. If the payment fails, the order is cancelled automatically.",
    );
  }

  // What's left to give back for this seller's part.
  let refundAmount = 0;
  if ((paid || cashCollected) && payment) {
    const refunded = await prisma.refund.aggregate({
      where: { paymentId: payment.id, status: { in: ['PENDING', 'SUCCESS'] } },
      _sum: { amountInPesewas: true },
    });
    const remaining = payment.amountInPesewas - (refunded._sum.amountInPesewas ?? 0);
    refundAmount = Math.max(0, Math.min(partial?.refund ?? sellerOrder.totalInPesewas, remaining));
  }

  // Where the money goes: back through Paystack when paid there; otherwise to
  // the customer's mobile money number (direct MoMo payments, and cash).
  let route: RefundRoute = { via: 'none' };
  if (refundAmount > 0 && payment) {
    if (paid && payment.gatewayProvider === 'paystack' && payment.gatewayReference) {
      route = { via: 'paystack-refund', reference: payment.gatewayReference };
    } else {
      const phone = (paid && payment.momoPhoneNumber) || order.customerPhone || order.shippingPhone;
      const network = (paid && payment.momoNetwork) || paystackService.momoNetworkFromPhone(phone);
      if (!phone || !network) {
        throw new ApiError(
          409,
          `The customer's phone number (${phone || 'none'}) isn't a mobile money number, so the refund can't be sent. Contact support to refund this order.`,
        );
      }
      route = { via: 'momo-transfer', phone: toLocalPhone(phone), network, name: order.shippingFullName };
    }
  }

  const toStatus: SellerOrderStatus = partial ? fromStatus : kind === 'CANCEL' ? 'CANCELLED' : 'REFUNDED';
  const action = kind === 'CANCEL' ? 'Cancelled' : 'Refunded';
  const note = `${action} by seller: ${reason}`;

  // 1. Claim the change, so nothing below can run twice. updatedAt also catches
  // another return being refunded at the same moment, which changes the amounts.
  const takeOut = partial && {
    subtotalInPesewas: partial.goods,
    discountInPesewas: partial.goods - partial.refund,
    totalInPesewas: partial.refund,
    platformFeeInPesewas: partial.fee,
    payoutAmountInPesewas: partial.payout,
  };
  const changeBy = (op: 'increment' | 'decrement') =>
    Object.fromEntries(Object.entries(takeOut ?? {}).map(([field, amount]) => [field, { [op]: amount }]));
  const justChanged = new ApiError(409, 'This order was just updated. Refresh the page and try again.');

  await prisma.$transaction(async (tx) => {
    const claim = await tx.sellerOrder.updateMany({
      where: { id: sellerOrder.id, status: fromStatus, updatedAt: sellerOrder.updatedAt },
      data: partial ? changeBy('decrement') : { status: toStatus },
    });
    if (claim.count === 0) throw justChanged;
    if (!partial) return;

    const claimedReturn = await tx.returnRequest.updateMany({
      where: { id: input.returnId, status: 'APPROVED' },
      data: { status: 'REFUNDED', refundInPesewas: refundAmount },
    });
    if (claimedReturn.count === 0) throw justChanged;
    for (const line of partial.lines) {
      await tx.orderItem.update({ where: { id: line.orderItemId }, data: { returnedQuantity: { increment: line.quantity } } });
    }
  });
  const releaseClaim = async (tx: Tx) => {
    if (!partial) {
      await tx.sellerOrder.updateMany({ where: { id: sellerOrder.id, status: toStatus }, data: { status: fromStatus } });
      return;
    }
    await tx.sellerOrder.update({ where: { id: sellerOrder.id }, data: changeBy('increment') });
    await tx.returnRequest.update({ where: { id: input.returnId }, data: { status: 'APPROVED', refundInPesewas: null } });
    for (const line of partial.lines) {
      await tx.orderItem.update({ where: { id: line.orderItemId }, data: { returnedQuantity: { decrement: line.quantity } } });
    }
  };

  // 2. Send the money back.
  let refundId: string | null = null;
  let gatewayReference: string | null = null;
  const refundOutcome: SellerRefundOutcome =
    route.via === 'paystack-refund' ? 'ORIGINAL_PAYMENT' : route.via === 'momo-transfer' ? 'MOBILE_MONEY' : 'NONE';
  if (route.via !== 'none' && payment) {
    const refund = await prisma.refund.create({
      data: { paymentId: payment.id, amountInPesewas: refundAmount, reason: note, status: 'PENDING' },
    });
    refundId = refund.id;

    try {
      gatewayReference = await sendRefund(route, refundAmount, order.orderNumber);
    } catch (error) {
      console.error('[seller-order] Refund not sent:', error);
      await prisma.$transaction(async (tx) => {
        await tx.refund.update({ where: { id: refund.id }, data: { status: 'FAILED' } });
        await releaseClaim(tx);
      });
      throw new ApiError(
        502,
        "The payment provider didn't accept the refund, so nothing was changed. Please try again in a few minutes.",
      );
    }
  }

  // 3. Bookkeeping: refund record, stock, seller wallet, payment, parent order, customer.
  try {
    const orderStatus = await prisma.$transaction(async (tx) => {
      if (refundId) {
        await tx.refund.update({
          where: { id: refundId },
          data: { status: 'SUCCESS', processedAt: new Date(), gatewayReference },
        });
      }

      if (restock) {
        await restoreOrderStock(tx, order.id, note, actorUserId, { sellerOrderId: sellerOrder.id, lines: partial?.lines });
      }

      const walletNote = `${action} order #${order.orderNumber}: ${reason}`;
      if (paid) {
        await reverseSellerEarnings(tx, sellerOrder, partial?.payout ?? sellerOrder.payoutAmountInPesewas, walletNote);
      } else if (cashCollected && refundAmount > 0) {
        const charged = partial ? partial.refund - partial.payout : cashSettlement(sellerOrder);
        await reverseCashSale(tx, sellerOrder, refundAmount, charged, walletNote);
      }

      if (refundId && payment) {
        const refunded = await tx.refund.aggregate({
          where: { paymentId: payment.id, status: { in: ['PENDING', 'SUCCESS'] } },
          _sum: { amountInPesewas: true },
        });
        const total = refunded._sum.amountInPesewas ?? 0;
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: total >= payment.amountInPesewas ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
        });
      }

      if (kind === 'REFUND' && !partial) {
        if (input.returnId) {
          await tx.returnRequest.update({ where: { id: input.returnId }, data: { refundInPesewas: refundAmount } });
        }
        await tx.returnRequest.updateMany({
          where: { sellerOrderId: sellerOrder.id, status: { in: OPEN_RETURN } },
          data: { status: 'REFUNDED' },
        });
      }

      const parentStatus = await syncParentOrderStatus(tx, order.id);

      const store = sellerOrder.seller?.businessName || 'The seller';
      const money =
        refundOutcome === 'ORIGINAL_PAYMENT'
          ? ` ${formatCedis(refundAmount)} is being refunded to your original payment method.`
          : refundOutcome === 'MOBILE_MONEY' && route.via === 'momo-transfer'
            ? ` ${formatCedis(refundAmount)} is being sent to your mobile money number ending ${route.phone.slice(-4)}.`
            : '';
      await tx.notification.create({
        data: {
          userId: order.userId,
          type: 'ORDER',
          title:
            kind === 'CANCEL'
              ? `Items in order #${order.orderNumber} were cancelled`
              : `Items in order #${order.orderNumber} were refunded`,
          message: `${store} ${kind === 'CANCEL' ? 'cancelled' : 'refunded'} ${partial?.names ?? 'your items'}. Reason: ${reason}.${money}`,
          linkUrl: `/account/orders/${order.id}`,
        },
      });

      return parentStatus;
    });

    return {
      sellerOrderId: sellerOrder.id,
      status: toStatus,
      orderStatus,
      refundedInPesewas: refundAmount,
      refund: refundOutcome,
      restocked: restock,
    };
  } catch (error) {
    // The money may already be on its way back; make this easy to find and fix.
    console.error('[seller-order] Refund sent but bookkeeping failed', {
      sellerOrderId: sellerOrder.id,
      refundId,
      refundOutcome,
      error,
    });
    throw error;
  }
}

/** Refund the items of an approved return, once the seller has them back. */
export async function refundReturn(
  sellerProfileId: string,
  returnId: string,
  restock: boolean,
  actorUserId: string,
): Promise<CloseSellerOrderResult> {
  const request = await prisma.returnRequest.findFirst({
    where: { id: returnId, sellerOrder: { sellerId: sellerProfileId } },
    select: { sellerOrderId: true, reason: true },
  });
  if (!request) throw new ApiError(404, 'Return request not found');
  return closeSellerOrder(
    sellerProfileId,
    request.sellerOrderId,
    { kind: 'REFUND', reason: `Return: ${request.reason}`, restock, returnId },
    actorUserId,
  );
}

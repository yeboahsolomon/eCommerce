import type { PaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { config } from "../config/env.js";
import { ApiError } from "../middleware/error.middleware.js";
import { paystackService, type PaystackTransaction } from "./paystack.service.js";
import { payoutService } from "./payout.service.js";
import { emailService } from "./email.service.js";
import { emailSellersNewOrder } from "./seller-alerts.service.js";
import { closeUnpaidOrder } from "./order-stock.service.js";
import { raisePaymentAlert } from "./payment-alerts.service.js";

type Tx = Prisma.TransactionClient;

/** Money has already been taken for these; they are never settled again. */
export const SETTLED_PAYMENT_STATUSES = ["SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"] as const;

/**
 * How long an order that is paid online keeps its items while the customer pays.
 * After that it is cancelled and its stock released (expireUnpaidOrders).
 */
export const PAYMENT_WINDOW_MINUTES = 60;

const UNPAID_ORDER_STATUSES = ["PENDING", "PAYMENT_PENDING"] as const;

/** What a payment attempt came to, as far as the customer is concerned. */
export type PaymentOutcome =
  | "SUCCESS" // paid
  | "PENDING" // not decided yet, e.g. a mobile money prompt waiting for approval
  | "FAILED" // declined; the customer can try again
  | "ABANDONED"; // the customer left Paystack's page without paying

export type PaymentChannel = "card" | "mobile_money";

type Network = "MTN" | "TELECEL" | "AIRTELTIGO";

const MOMO_METHOD: Record<Network, PaymentMethod> = {
  MTN: "MOMO_MTN",
  TELECEL: "MOMO_VODAFONE",
  AIRTELTIGO: "MOMO_AIRTELTIGO",
};

const NETWORK_OF_METHOD: Partial<Record<PaymentMethod, Network>> = {
  MOMO_MTN: "MTN",
  MOMO_VODAFONE: "TELECEL",
  MOMO_AIRTELTIGO: "AIRTELTIGO",
};

/** The mobile money method for a network, MTN when it isn't known. */
export const momoMethodFor = (network: Network | null | undefined): PaymentMethod =>
  network ? MOMO_METHOD[network] : "MOMO_MTN";

/** "GHS 12.50" from pesewas */
const money = (pesewas: number, currency?: string | null) => `${currency || "GHS"} ${(pesewas / 100).toFixed(2)}`;

const isSettled = (status: string) => (SETTLED_PAYMENT_STATUSES as readonly string[]).includes(status);

/** Paystack's statuses for a payment that may still go through. */
const outcomeOf = (status: string): PaymentOutcome => {
  if (status === "success") return "SUCCESS";
  if (status === "failed" || status === "reversed") return "FAILED";
  if (status === "abandoned") return "ABANDONED";
  return "PENDING";
};

const metadataOf = (t: PaystackTransaction) => {
  if (t.metadata && typeof t.metadata === "object") return t.metadata;
  if (typeof t.metadata === "string") {
    try {
      return JSON.parse(t.metadata) as { orderId?: string };
    } catch {
      return {};
    }
  }
  return {};
};

const paymentWithOrder = {
  order: { select: { id: true, orderNumber: true, userId: true, status: true } },
} as const;

export class PaymentService {
  // ━━━━━━━━ Starting a payment ━━━━━━━━

  /**
   * Start a Paystack payment for an unpaid order, or start again after the
   * customer closed Paystack's page or a payment was declined. Every attempt
   * gets a new reference; one that went through after all is settled first.
   */
  async startPaystackPayment(orderId: string, options: { userId?: string; channel?: PaymentChannel } = {}) {
    const order = await prisma.order.findFirst({
      where: { id: orderId, ...(options.userId ? { userId: options.userId } : {}) },
      include: { payment: true, user: { select: { email: true } } },
    });
    if (!order) throw new ApiError(404, "Order not found");

    const payment = order.payment;
    if (payment && isSettled(payment.status)) throw new ApiError(409, "This order is already paid");
    if (!(UNPAID_ORDER_STATUSES as readonly string[]).includes(order.status)) {
      throw new ApiError(409, "This order was closed, so it can't be paid any more. Place a new order instead.");
    }
    if (payment?.method === "CASH_ON_DELIVERY") {
      throw new ApiError(409, "This order is paid on delivery");
    }

    // The last attempt may have gone through after all (a mobile money prompt approved late)
    if (payment?.gatewayProvider === "paystack" && payment.gatewayReference) {
      const outcome = await this.checkPaystackPayment(payment.gatewayReference).catch(() => null);
      if (outcome === "SUCCESS") throw new ApiError(409, "This order is already paid");
    }

    const channel: PaymentChannel = options.channel ?? (payment?.method === "CARD" ? "card" : "mobile_money");
    const network =
      (payment?.method && NETWORK_OF_METHOD[payment.method]) ||
      paystackService.momoNetworkFromPhone(payment?.momoPhoneNumber || order.customerPhone);
    const method: PaymentMethod = channel === "card" ? "CARD" : momoMethodFor(network);
    const reference = paystackService.generateReference();

    const started = await paystackService.initializeTransaction({
      email: order.customerEmail || order.user?.email || "",
      amount: order.totalInPesewas,
      reference,
      currency: "GHS",
      callback_url: `${config.frontendUrl}/payment/callback`,
      channels: [channel],
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        ...(order.userId ? { userId: order.userId } : {}),
        custom_fields: [{ display_name: "Order number", variable_name: "order_number", value: order.orderNumber }],
      },
    });
    if (!started?.status || !started.data?.authorization_url) {
      console.error(`Paystack would not start a payment for order ${order.orderNumber}:`, started?.message);
      throw new ApiError(502, "The payment couldn't be started. Try again in a moment.");
    }

    const attempt = {
      method,
      status: "PROCESSING" as const,
      gatewayProvider: "paystack",
      gatewayReference: reference,
      momoNetwork: channel === "mobile_money" ? network : null,
      initiatedAt: new Date(),
      failureReason: null,
      failedAt: null,
    };
    await prisma.$transaction([
      prisma.payment.upsert({
        where: { orderId: order.id },
        update: attempt,
        create: { ...attempt, orderId: order.id, amountInPesewas: order.totalInPesewas },
      }),
      prisma.order.updateMany({ where: { id: order.id, status: "PENDING" }, data: { status: "PAYMENT_PENDING" } }),
    ]);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      reference,
      authorizationUrl: started.data.authorization_url,
      accessCode: started.data.access_code,
      /** popup: open Paystack's checkout on our page (InlineJS); redirect: go to authorizationUrl (simulated payments) */
      checkout: paystackService.isSandbox ? ("redirect" as const) : ("popup" as const),
      amount: order.totalInPesewas / 100,
      channel,
    };
  }

  // ━━━━━━━━ Learning how a payment went ━━━━━━━━

  /** Ask Paystack how a payment went, and record it. */
  async checkPaystackPayment(reference: string): Promise<PaymentOutcome> {
    const answer = await paystackService.verifyTransaction(reference);
    // "Transaction reference not found": the customer never reached Paystack's page
    if (!answer?.status || !answer.data) return "ABANDONED";
    return this.applyPaystackTransaction(answer.data);
  }

  /**
   * Record what Paystack says about a transaction: from a webhook (signature
   * checked) or from asking Paystack. Safe to call any number of times, in any
   * order: a payment is settled once, and a later failure never undoes it.
   */
  async applyPaystackTransaction(t: PaystackTransaction): Promise<PaymentOutcome> {
    const outcome = outcomeOf(t.status);
    let payment = await prisma.payment.findFirst({
      where: { gatewayReference: t.reference },
      include: paymentWithOrder,
    });

    // A success for an earlier attempt of the same order, after a new one was started
    const orderId = metadataOf(t).orderId;
    if (!payment && outcome === "SUCCESS" && typeof orderId === "string") {
      payment = await prisma.payment.findFirst({
        where: { orderId, gatewayProvider: "paystack" },
        include: paymentWithOrder,
      });
    }
    if (!payment) {
      if (outcome === "SUCCESS") {
        await raisePaymentAlert({
          kind: "UNMATCHED_PAYMENT",
          reference: t.reference,
          amountInPesewas: t.amount,
          message: `Paystack took ${money(t.amount, t.currency)} (${t.reference}) that matches no order here.`,
        });
      }
      return outcome;
    }

    if (outcome === "SUCCESS") {
      if (isSettled(payment.status)) {
        if (payment.gatewayReference !== t.reference) {
          await raisePaymentAlert({
            kind: "DOUBLE_PAYMENT",
            reference: t.reference,
            paymentId: payment.id,
            orderId: payment.order.id,
            orderNumber: payment.order.orderNumber,
            amountInPesewas: t.amount,
            message: `Order ${payment.order.orderNumber} was paid twice: ${payment.gatewayReference} and ${t.reference} (${money(t.amount, t.currency)}).`,
          });
        }
        return "SUCCESS";
      }

      // Never trust that the amount paid is the order's: check it
      if (t.amount !== payment.amountInPesewas || (t.currency && t.currency !== "GHS")) {
        const reason = `Paystack reports ${money(t.amount, t.currency)} paid; the order is ${money(payment.amountInPesewas)}. Check payment ${t.reference} in the Paystack dashboard.`;
        await raisePaymentAlert({
          kind: "AMOUNT_MISMATCH",
          reference: t.reference,
          paymentId: payment.id,
          orderId: payment.order.id,
          orderNumber: payment.order.orderNumber,
          amountInPesewas: t.amount,
          message: `Order ${payment.order.orderNumber}: ${reason}`,
        });
        await prisma.payment.updateMany({
          where: { id: payment.id, status: { notIn: [...SETTLED_PAYMENT_STATUSES] } },
          data: { failureReason: reason },
        });
        return "PENDING";
      }

      await this.settle(payment.id, payment.order, t);
      return "SUCCESS";
    }

    // Declined: the customer may try again until the order expires
    if (outcome === "FAILED" && payment.gatewayReference === t.reference) {
      await prisma.payment.updateMany({
        where: { id: payment.id, status: { in: ["PENDING", "PROCESSING"] } },
        data: {
          status: "FAILED",
          failedAt: new Date(),
          failureReason: t.gateway_response || "The payment was declined",
        },
      });
    }
    return outcome;
  }

  /**
   * Mark a payment as paid, confirm its order and credit the sellers, once.
   * If the order was closed before the money arrived (it expired), the payment
   * is refunded instead.
   */
  private async settle(paymentId: string, order: { id: string; orderNumber: string }, t: PaystackTransaction) {
    const orderId = order.id;
    const channel = t.channel || t.authorization?.channel;
    const isMomo = channel === "mobile_money";
    const network = isMomo
      ? paystackService.momoNetworkFromName(t.authorization?.bank || t.authorization?.brand) ||
        paystackService.momoNetworkFromPhone(t.authorization?.mobile_money_number || t.customer?.phone)
      : null;

    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.payment.findUnique({ where: { id: paymentId }, select: { method: true, momoNetwork: true } });
      const knownNetwork = network || (current?.method && NETWORK_OF_METHOD[current.method]) || null;
      const { count } = await tx.payment.updateMany({
        where: { id: paymentId, status: { notIn: [...SETTLED_PAYMENT_STATUSES] } },
        data: {
          status: "SUCCESS",
          confirmedAt: t.paid_at ? new Date(t.paid_at) : new Date(),
          gatewayProvider: "paystack",
          gatewayReference: t.reference,
          gatewayResponse: {
            channel: channel ?? null,
            gateway_response: t.gateway_response ?? null,
            paid_at: t.paid_at ?? null,
          },
          failureReason: null,
          failedAt: null,
          ...(isMomo
            ? {
                method: momoMethodFor(knownNetwork),
                momoNetwork: knownNetwork,
                ...(t.authorization?.mobile_money_number ? { momoPhoneNumber: t.authorization.mobile_money_number } : {}),
                cardLast4: null,
                cardBrand: null,
              }
            : channel === "card"
              ? { method: "CARD", cardLast4: t.authorization?.last4 || null, cardBrand: t.authorization?.card_type?.trim() || null }
              : {}),
        },
      });
      if (count === 0) return "already" as const;

      const { count: confirmed } = await tx.order.updateMany({
        where: { id: orderId, status: { in: [...UNPAID_ORDER_STATUSES] } },
        data: { status: "CONFIRMED", confirmedAt: new Date() },
      });
      if (confirmed === 0) return "late" as const;

      await this.creditSellers(tx, orderId);
      return "settled" as const;
    });

    if (result === "settled") {
      console.log(`✅ Payment ${t.reference} confirmed`);
      this.sendPaymentConfirmationEmail(orderId).catch((e) => console.error("Payment email failed:", e));
      emailSellersNewOrder(orderId).catch((e) => console.error("Seller order emails failed:", e));
    } else if (result === "late") {
      await this.refundLatePayment(paymentId, order, t);
    }
  }

  /** Money that arrived after the order was closed goes straight back. */
  private async refundLatePayment(paymentId: string, order: { id: string; orderNumber: string }, t: PaystackTransaction) {
    const refunded = await paystackService.createRefund(t.reference).catch(() => false);
    await prisma.$transaction([
      prisma.payment.update({
        where: { id: paymentId },
        data: refunded
          ? { status: "REFUNDED", failureReason: "Paid after the order was closed, so it was refunded" }
          : { failureReason: "Paid after the order was closed. The refund failed: refund it from the Paystack dashboard" },
      }),
      ...(refunded
        ? [
            prisma.refund.create({
              data: {
                paymentId,
                amountInPesewas: t.amount,
                reason: "Paid after the order was closed",
                gatewayReference: t.reference,
                status: "SUCCESS",
                processedAt: new Date(),
              },
            }),
          ]
        : []),
    ]);
    if (!refunded) {
      await raisePaymentAlert({
        kind: "LATE_REFUND_FAILED",
        reference: t.reference,
        paymentId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        amountInPesewas: t.amount,
        message: `${money(t.amount, t.currency)} (${t.reference}) was paid after order ${order.orderNumber} closed, and the automatic refund failed.`,
      });
    }
  }

  /**
   * Hold each seller's earnings (after the platform fee) until delivery. A line
   * records the fee for the seller's information; it shares the sale's
   * reference, which marks it as already taken off (see seller.service).
   */
  private async creditSellers(tx: Tx, orderId: string) {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        orderNumber: true,
        sellerOrders: {
          select: { id: true, sellerId: true, status: true, payoutAmountInPesewas: true, platformFeeInPesewas: true },
        },
      },
    });
    if (!order) return;

    for (const part of order.sellerOrders) {
      if (part.status === "CANCELLED" || part.status === "REFUNDED") continue;
      const payout = part.payoutAmountInPesewas;
      if (payout <= 0) continue;

      const wallet = await tx.sellerWallet.upsert({
        where: { sellerId: part.sellerId },
        create: { sellerId: part.sellerId },
        update: {},
      });
      await tx.sellerWallet.update({
        where: { id: wallet.id },
        data: { pendingBalance: { increment: payout }, totalEarned: { increment: payout } },
      });
      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          type: "SALE",
          amount: payout,
          balanceBefore: wallet.pendingBalance,
          balanceAfter: wallet.pendingBalance + payout,
          description: `Sale from order #${order.orderNumber}`,
          referenceId: part.id,
        },
      });
      if (part.platformFeeInPesewas > 0) {
        await tx.transaction.create({
          data: {
            walletId: wallet.id,
            type: "COMMISSION",
            amount: -part.platformFeeInPesewas,
            balanceBefore: wallet.pendingBalance + payout,
            balanceAfter: wallet.pendingBalance + payout,
            description: `Platform fee for order #${order.orderNumber}, already taken off the sale`,
            referenceId: part.id,
          },
        });
      }
    }
  }

  async sendPaymentConfirmationEmail(orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { user: { select: { email: true, firstName: true } }, payment: true },
    });
    const to = order?.customerEmail || order?.user?.email;
    if (!order || !to) return;
    await emailService.sendPaymentConfirmationEmail(
      to,
      order.user?.firstName || order.shippingFullName || "there",
      order.orderNumber,
      (order.totalInPesewas / 100).toFixed(2),
      order.payment?.method || "N/A",
    );
  }

  // ━━━━━━━━ Entry points ━━━━━━━━

  /** The customer is back from Paystack's page: how did it go? */
  async verifyForCustomer(reference: string, userId: string) {
    const find = () =>
      prisma.payment.findFirst({
        where: { gatewayReference: reference, order: { userId } },
        include: paymentWithOrder,
      });
    const payment = await find();
    if (!payment) throw new ApiError(404, "Payment not found");

    let status: PaymentOutcome;
    if (isSettled(payment.status)) status = "SUCCESS";
    else {
      try {
        status = await this.checkPaystackPayment(reference);
      } catch (error) {
        console.error("Paystack verify failed:", error);
        status = "PENDING"; // Paystack unreachable: the webhook will still tell us
      }
    }

    const latest = (await find()) ?? payment;
    return {
      status,
      orderId: latest.order.id,
      orderNumber: latest.order.orderNumber,
      method: latest.method,
      cardLast4: latest.cardLast4,
      cardBrand: latest.cardBrand,
      momoNetwork: latest.momoNetwork,
      amount: latest.amountInPesewas / 100,
      /** Why it failed, in Paystack's words */
      message: status === "FAILED" ? latest.failureReason : null,
      /** Whether the customer can still try again */
      canRetry: status !== "SUCCESS" && (UNPAID_ORDER_STATUSES as readonly string[]).includes(latest.order.status),
    };
  }

  /** A webhook whose signature was checked. */
  async handlePaystackEvent(event: { event?: string; data?: any }) {
    const data = event?.data;
    if (!data) return;
    switch (event.event) {
      case "charge.success":
      case "charge.failed":
        if (typeof data.reference === "string") {
          await this.applyPaystackTransaction({ ...data, status: event.event === "charge.success" ? "success" : "failed" });
        }
        return;
      case "transfer.success":
      case "transfer.failed":
      case "transfer.reversed": {
        const outcome = event.event.slice("transfer.".length) as "success" | "failed" | "reversed";
        await payoutService.settle([data.reference, data.transfer_code], outcome, data.reason);
        return;
      }
    }
  }

  /**
   * Close orders that weren't paid within PAYMENT_WINDOW_MINUTES, releasing
   * their stock and coupon. Each is checked with Paystack first: a payment that
   * went through is settled, and one still waiting for approval on a phone gets
   * one more window. Returns how many orders were closed.
   */
  async expireUnpaidOrders(now = new Date()): Promise<number> {
    const windowMs = PAYMENT_WINDOW_MINUTES * 60_000;
    const stale = await prisma.order.findMany({
      where: {
        status: { in: [...UNPAID_ORDER_STATUSES] },
        payment: {
          method: { not: "CASH_ON_DELIVERY" },
          status: { notIn: [...SETTLED_PAYMENT_STATUSES] },
          initiatedAt: { lt: new Date(now.getTime() - windowMs) },
        },
      },
      select: { id: true, payment: { select: { id: true, gatewayReference: true, gatewayProvider: true, initiatedAt: true } } },
      orderBy: { createdAt: "asc" },
      take: 100,
    });

    let closed = 0;
    for (const order of stale) {
      const payment = order.payment!;
      if (payment.gatewayProvider === "paystack" && payment.gatewayReference) {
        let outcome: PaymentOutcome;
        try {
          outcome = await this.checkPaystackPayment(payment.gatewayReference);
        } catch {
          continue; // Paystack unreachable: decide next time
        }
        if (outcome === "SUCCESS") continue;
        if (outcome === "PENDING" && payment.initiatedAt.getTime() > now.getTime() - 2 * windowMs) continue;
      }

      const didClose = await prisma.$transaction(async (tx) => {
        const done = await closeUnpaidOrder(order.id, "CANCELLED", "Not paid in time", { tx });
        if (done) {
          await tx.payment.updateMany({
            where: { id: payment.id, status: { notIn: [...SETTLED_PAYMENT_STATUSES] } },
            data: { status: "CANCELLED", failureReason: `Not paid within ${PAYMENT_WINDOW_MINUTES} minutes` },
          });
        }
        return done;
      });
      if (didClose) closed++;
    }
    return closed;
  }

  // ━━━━━━━━ Reading ━━━━━━━━

  async getRefundsForOrder(orderId: string, user: { id: string }) {
    const order = await prisma.order.findFirst({
      where: { id: orderId, userId: user.id },
      include: { payment: true },
    });
    if (!order || !order.payment) throw new Error("Order not found");
    const refunds = await prisma.refund.findMany({
      where: { paymentId: order.payment.id },
      orderBy: { createdAt: "desc" },
    });
    return refunds.map((r) => ({
      id: r.id,
      amountInCedis: r.amountInPesewas / 100,
      reason: r.reason,
      status: r.status,
      processedAt: r.processedAt,
      createdAt: r.createdAt,
    }));
  }

  async getPaymentForOrder(orderId: string, userId: string) {
    const payment = await prisma.payment.findFirst({
      where: { orderId, order: { userId } },
      include: { order: { select: { orderNumber: true, status: true } } },
    });
    if (!payment) throw new Error("Payment not found");
    return {
      id: payment.id,
      status: payment.status,
      method: payment.method,
      provider: payment.gatewayProvider,
      amount: payment.amountInPesewas / 100,
      reference: payment.gatewayReference,
      orderNumber: payment.order.orderNumber,
      cardLast4: payment.cardLast4,
      cardBrand: payment.cardBrand,
      momoNetwork: payment.momoNetwork,
      momoPhoneNumber: payment.momoPhoneNumber,
      confirmedAt: payment.confirmedAt,
      failureReason: payment.failureReason,
    };
  }

  async getPaymentHistory(userId: string, page: number, limit: number) {
    const [payments, total] = await Promise.all([
      prisma.payment.findMany({
        where: { order: { userId } },
        include: {
          order: { select: { orderNumber: true, status: true, totalInPesewas: true, createdAt: true } },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: (page - 1) * limit,
      }),
      prisma.payment.count({ where: { order: { userId } } }),
    ]);
    return {
      payments: payments.map((p) => ({
        id: p.id,
        orderNumber: p.order.orderNumber,
        amount: p.amountInPesewas / 100,
        method: p.method,
        provider: p.gatewayProvider,
        status: p.status,
        reference: p.gatewayReference,
        cardLast4: p.cardLast4,
        momoNetwork: p.momoNetwork,
        confirmedAt: p.confirmedAt,
        createdAt: p.createdAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }
}

export const paymentService = new PaymentService();

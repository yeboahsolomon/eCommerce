/**
 * Order Service — Consolidated order creation logic
 *
 * Replaces the duplicate ACID-transaction code that lived in both
 * orders.routes.ts and checkout.routes.ts.  Every order goes through
 * this single service ensuring:
 *   • Real delivery-fee calculation (via DeliveryService)
 *   • Collision-safe order-number generation (crypto.randomBytes)
 *   • Inventory tracking + audit logging
 *   • Platform-seller fallback for un-owned products
 *   • Coupon validation & application
 *   • Paystack payment initialisation for non-COD orders
 *   • Order-confirmation email trigger
 */

import crypto from 'crypto';
import prisma from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { deliveryService } from './delivery.service.js';
import { normalizeRegion } from '../constants/ghana-regions.js';
import { paystackService } from './paystack.service.js';
import { paymentService, momoMethodFor } from './payment.service.js';
import { emailService } from './email.service.js';
import { CreateOrderInput } from '../utils/validators.js';
import { cartService } from './cart.service.js';
import { applyCoupon } from './coupon.service.js';
import { hashPassword } from '../utils/helpers.js';
import { config } from '../config/env.js';
import { isStoreClosed } from '../utils/product-visibility.js';
import { emailSellersNewOrder } from './seller-alerts.service.js';
import { PLATFORM_SELLER_SLUG, platformName, officialStoreName } from './branding.service.js';
import { getPayOnDeliveryRules, payOnDeliveryRefusal } from './pay-on-delivery.service.js';

export { PLATFORM_SELLER_SLUG } from './branding.service.js';

// ━━━━━━━━━━━━━━━━━━━━━━ Types ━━━━━━━━━━━━━━━━━━━━━━

export interface CreateOrderResult {
  order: any;
  paymentUrl: string | null;
  reference: string | null;
  /** Paystack's access code, to open its checkout on our page */
  accessCode: string | null;
  /** popup: open Paystack's checkout on our page; redirect: go to paymentUrl */
  checkout: 'popup' | 'redirect' | null;
}

// ━━━━━━━━━━━━━━━━━━━━━━ Helpers ━━━━━━━━━━━━━━━━━━━━━━

/**
 * Generate a collision-safe order number.
 * Format: GH-YYYYMMDD-XXXXXX  (6 hex chars → 16.7 M values/day)
 */
function generateOrderNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase(); // 6 hex chars
  return `GH-${datePart}-${randomPart}`;
}

// ━━━━━━━━━━━━━━━━━━━━━━ Service ━━━━━━━━━━━━━━━━━━━━━━

class OrderService {
  /**
   * Create a new order from the authenticated user's cart.
   * This is the *only* place where orders are born.
   */
  async createOrder(
    userId: string | null,
    sessionId: string,
    orderData: CreateOrderInput,
  ): Promise<CreateOrderResult> {
    // ────────── 1. Load & validate cart ──────────

    const cart = await cartService.getCart(userId, sessionId);

    if (!cart || cart.items.length === 0) {
      throw new ApiError(400, 'Your cart is empty. Add items before checkout.');
    }
    // Stock & availability checks
    for (const item of cart.items) {
      if (!item.product.isActive || isStoreClosed(item.product.seller)) {
        throw new ApiError(400, `"${item.product.name}" is no longer available.`);
      }

      const trackInventory = item.product.trackInventory;
      const stockQuantity = item.variant ? item.variant.stockQuantity : item.product.stockQuantity;
      const allowBackorder = item.product.allowBackorder;

      if (
        trackInventory &&
        stockQuantity < item.quantity &&
        !allowBackorder
      ) {
        const nameDisplay = item.variant ? `${item.product.name} (${item.variant.name})` : `"${item.product.name}"`;
        throw new ApiError(
          400,
          `${nameDisplay} only has ${stockQuantity} items in stock.`,
        );
      }
    }

    // ────────── 2. Group items by seller ──────────

    type CartItemWithProduct = (typeof cart.items)[number];
    const sellerGroups = new Map<
      string,
      { items: CartItemWithProduct[]; seller: any; shippingFee: number }
    >();

    for (const item of cart.items) {
      const sellerId = item.product.sellerId || 'PLATFORM';
      if (!sellerGroups.has(sellerId)) {
        sellerGroups.set(sellerId, {
          items: [],
          seller: item.product.seller,
          shippingFee: 0,
        });
      }
      sellerGroups.get(sellerId)!.items.push(item);
    }

    // ────────── 3. Calculate delivery fees per seller ──────────

    let totalShippingFeeInPesewas = 0;

    for (const [, group] of sellerGroups) {
      // Manual per-product fees + zone/weight calculation for the rest
      const result = deliveryService.calculateSellerGroupFee({
        items: group.items.map((item) => ({
          quantity: item.quantity,
          weightInGrams: item.product.weightInGrams,
          deliveryFeeInPesewas: item.product.deliveryFeeInPesewas,
        })),
        sellerRegion: group.seller?.ghanaRegion || null,
        sellerCity: group.seller?.businessAddress || null,
        buyerRegion: orderData.shippingRegion,
        buyerCity: orderData.shippingCity,
      });
      group.shippingFee = result.feeInPesewas;
      totalShippingFeeInPesewas += result.feeInPesewas;
    }

    // ────────── 4. Subtotals ──────────

    const subtotalInPesewas = cart.items.reduce(
      (sum: number, item: any) => sum + ((item.variant?.priceInPesewas || item.product.priceInPesewas) * item.quantity),
      0,
    );

    // ────────── 5. Coupon ──────────

    const coupon = orderData.couponCode
      ? await applyCoupon(
          orderData.couponCode,
          new Map([...sellerGroups].map(([sellerId, group]) => [sellerId, group.items.reduce(
            (sum: number, item: any) => sum + ((item.variant?.priceInPesewas || item.product.priceInPesewas) * item.quantity),
            0,
          )])),
        )
      : null;
    const discountInPesewas = coupon?.discountInPesewas ?? 0;

    const taxInPesewas = 0; // Tax engine placeholder
    const totalInPesewas =
      subtotalInPesewas - discountInPesewas + totalShippingFeeInPesewas + taxInPesewas;

    if (orderData.paymentMethod === 'CASH_ON_DELIVERY') {
      const refusal = payOnDeliveryRefusal(await getPayOnDeliveryRules(), totalInPesewas);
      if (refusal) throw new ApiError(400, refusal, true, 'PAY_ON_DELIVERY_UNAVAILABLE');
    }

    // ────────── 6. Generate order number & resolve user ──────────

    const orderNumber = generateOrderNumber();

    let finalUserId = userId;
    if (!finalUserId) {
        // Create a guest user
        const guestEmail = orderData.customerEmail;
        const guestPhone = orderData.customerPhone;
        const guestName = orderData.shippingFullName.split(' ');
        const firstName = guestName[0];
        const lastName = guestName.slice(1).join(' ') || 'Guest';
        const randomPassword = crypto.randomBytes(8).toString('hex');
        const hashedPassword = await hashPassword(randomPassword);

        // Check if a user with this email already exists
        let existingUser = await prisma.user.findUnique({ where: { email: guestEmail } });
        if (existingUser) {
           finalUserId = existingUser.id;
        } else {
           const newUser = await prisma.user.create({
              data: {
                  email: guestEmail,
                  phone: guestPhone,
                  firstName,
                  lastName,
                  password: hashedPassword,
                  role: 'BUYER'
              }
           });
           finalUserId = newUser.id;
        }
    }

    // ────────── 6.5 Calculate Risk Flag ──────────

    let internalRiskFlag = false;
    let riskReason: string | null = null;
    
    // Condition 1: Unusually large order amount (e.g., > 10,000 GHS / 1,000,000 Pesewas)
    if (totalInPesewas > 1000000) {
        internalRiskFlag = true;
        riskReason = "Unusually large order amount";
    }

    // Condition 2: Delivery address differs significantly from default address
    if (!internalRiskFlag && finalUserId) {
        const defaultAddress = await prisma.address.findFirst({
            where: { userId: finalUserId, isDefault: true }
        });
        if (defaultAddress) {
            // Normalise region names so legacy values (e.g. "Brong-Ahafo") don't trigger false positives
            const defaultRegionNorm = normalizeRegion(defaultAddress.region).toLowerCase();
            const shippingRegionNorm = normalizeRegion(orderData.shippingRegion).toLowerCase();
            const defaultCityNorm = defaultAddress.city.toLowerCase().trim();
            const shippingCityNorm = orderData.shippingCity.toLowerCase().trim();

            if (defaultRegionNorm !== shippingRegionNorm || defaultCityNorm !== shippingCityNorm) {
                internalRiskFlag = true;
                riskReason = "Delivery address differs significantly from default address";
            }
        }
    }

    // ────────── 7. ACID transaction ──────────

    const lowStockAlerts: Array<{
      to: string;
      sellerName: string;
      productName: string;
      variantName?: string;
      currentStock: number;
      threshold: number;
    }> = [];

    // Mobile money: the network is confirmed when Paystack reports the payment;
    // until then, go by the phone number.
    const momoNetwork = orderData.paymentMethod.startsWith('MOMO_')
      ? paystackService.momoNetworkFromPhone(orderData.momoPhoneNumber || orderData.customerPhone)
      : null;
    const paymentMethod = orderData.paymentMethod.startsWith('MOMO_')
      ? momoMethodFor(momoNetwork)
      : orderData.paymentMethod;

    const order = await prisma.$transaction(
      async (tx) => {
        // 7a. Create parent Order + Payment
        const newOrder = await tx.order.create({
          data: {
            orderNumber,
            userId: finalUserId!,
            status:
              orderData.paymentMethod === 'CASH_ON_DELIVERY'
                ? 'CONFIRMED'
                : 'PAYMENT_PENDING',

            subtotalInPesewas,
            shippingFeeInPesewas: totalShippingFeeInPesewas,
            taxInPesewas,
            discountInPesewas,
            totalInPesewas,
            couponCode: coupon?.code ?? null,

            shippingFullName: orderData.shippingFullName,
            shippingPhone: orderData.shippingPhone,
            shippingRegion: orderData.shippingRegion,
            shippingCity: orderData.shippingCity,
            shippingArea: orderData.shippingArea,
            shippingStreetAddress: orderData.shippingStreetAddress,
            shippingGpsAddress: orderData.shippingGpsAddress || null,

            customerEmail: orderData.customerEmail,
            customerPhone: orderData.customerPhone,
            
            internalRiskFlag,
            riskReason,

            notes: `Delivery Method: ${orderData.deliveryMethod || 'Standard'}${
              orderData.deliveryNotes ? `\nNotes: ${orderData.deliveryNotes}` : ''
            }`,

            payment: {
              create: {
                amountInPesewas: totalInPesewas,
                method: paymentMethod,
                status: 'PENDING',
                momoPhoneNumber: orderData.momoPhoneNumber || null,
                momoNetwork: momoNetwork,
              },
            },
          },
        });

        // 7b. Create Seller Orders
        let platformSellerId: string | null = null;

        for (const [sellerId, group] of sellerGroups.entries()) {
          const sellerSubtotal = group.items.reduce(
            (sum: number, item: any) => sum + ((item.variant?.priceInPesewas || item.product.priceInPesewas) * item.quantity),
            0,
          );

          // Resolve actual seller ID (create platform seller fallback if needed)
            let actualSellerId = sellerId;
            let actualSellerEmail = group.seller?.businessEmail;
            let actualSellerName = group.seller?.businessName;

            if (sellerId === 'PLATFORM') {
              if (!platformSellerId) {
                let platformSeller = await tx.sellerProfile.findFirst({
                  where: { slug: PLATFORM_SELLER_SLUG },
                });
                if (!platformSeller) {
                  platformSeller = await tx.sellerProfile.create({
                    data: {
                      userId: finalUserId!, // This fallback relies on the current user, or an admin
                      businessName: officialStoreName(),
                      slug: PLATFORM_SELLER_SLUG,
                      description: `Official ${platformName()} store`,
                      businessPhone: '0000000000',
                      businessAddress: 'Accra, Ghana',
                      ghanaRegion: 'Greater Accra',
                    },
                  });
                }
                platformSellerId = platformSeller.id;
              }
              actualSellerId = platformSellerId;
              // Add safe defaults for platform if we didn't have group.seller 
              // (usually we don't for platform seeded products)
              actualSellerEmail = actualSellerEmail || config.adminEmail;
              actualSellerName = actualSellerName || officialStoreName();
            }

          // Commission: use per-seller rate if set, else default 5%
          const commissionRate = group.seller?.commissionRate
            ? Number(group.seller.commissionRate)
            : 5;
          // A seller pays for their share of a coupon, and commission is only
          // charged on what is left. A coupon the platform pays for doesn't
          // change what the seller earns.
          const discountShare = coupon?.shares.get(sellerId) ?? 0;
          const salesAmount = coupon?.paidByPlatform ? sellerSubtotal : sellerSubtotal - discountShare;
          const platformFee = Math.round((salesAmount * commissionRate) / 100);
          const payoutAmount = salesAmount - platformFee;

          const sellerOrder = await tx.sellerOrder.create({
            data: {
              orderId: newOrder.id,
              sellerId: actualSellerId,
              status: 'PENDING',
              subtotalInPesewas: sellerSubtotal,
              shippingFeeInPesewas: group.shippingFee,
              discountInPesewas: discountShare,
              totalInPesewas: sellerSubtotal + group.shippingFee - discountShare,
              platformFeeInPesewas: platformFee,
              payoutAmountInPesewas: payoutAmount,
            },
          });

          // 7c. Order Items
          await tx.orderItem.createMany({
            data: group.items.map((item) => {
              const unitPrice = item.variant?.priceInPesewas || item.product.priceInPesewas;
              return {
                orderId: newOrder.id,
                sellerOrderId: sellerOrder.id,
                productId: item.productId,
                variantId: item.variant?.id || null,
                productName: item.product.name,
                variantName: item.variant?.name || null,
                productSku: item.variant?.sku || item.product.sku || null,
                productImage: item.product.images[0]?.url || null,
                quantity: item.quantity,
                unitPriceInPesewas: unitPrice,
                totalPriceInPesewas: unitPrice * item.quantity,
              };
            }),
          });

          // 7d. Inventory deduction + audit log
          for (const item of group.items) {
            if (item.product.trackInventory) {
              const isVariant = !!item.variant;
              const prevStock = isVariant ? item.variant.stockQuantity : item.product.stockQuantity;
              const lowStockThreshold = item.product.lowStockThreshold || 5;
              // Conditional decrement: the stock check and the write are one
              // statement, so two buyers racing for the last units can't both win.
              const stockGuard = item.product.allowBackorder
                ? {}
                : { stockQuantity: { gte: item.quantity } };
              const { count } = isVariant
                ? await tx.productVariant.updateMany({
                    where: { id: item.variant.id, ...stockGuard },
                    data: { stockQuantity: { decrement: item.quantity } },
                  })
                : await tx.product.updateMany({
                    where: { id: item.productId, ...stockGuard },
                    data: { stockQuantity: { decrement: item.quantity } },
                  });
              if (count === 0) {
                const nameDisplay = isVariant
                  ? `${item.product.name} (${item.variant.name})`
                  : `"${item.product.name}"`;
                throw new ApiError(409, `${nameDisplay} just sold out. Please update your cart.`);
              }
              const fresh = isVariant
                ? await tx.productVariant.findUnique({ where: { id: item.variant.id }, select: { stockQuantity: true } })
                : await tx.product.findUnique({ where: { id: item.productId }, select: { stockQuantity: true } });
              const newQuantity = fresh?.stockQuantity ?? prevStock - item.quantity;

              // Queue low stock email if threshold crossed
              if (prevStock > lowStockThreshold && newQuantity <= lowStockThreshold && actualSellerEmail && group.seller?.emailLowStock !== false) {
                lowStockAlerts.push({
                   to: actualSellerEmail,
                   sellerName: actualSellerName || 'Seller',
                   productName: item.product.name,
                   variantName: item.variant?.name,
                   currentStock: newQuantity,
                   threshold: lowStockThreshold
                });
              }

              await tx.inventoryLog.create({
                data: {
                  productId: item.productId,
                  action: 'SALE',
                  quantityChange: -item.quantity,
                  previousQuantity: prevStock,
                  newQuantity: newQuantity,
                  orderId: newOrder.id,
                  userId: finalUserId!,
                  notes: isVariant ? `Variant: ${item.variant.name} sold` : undefined,
                },
              });
            }
          }
        }

        // 7e. Increment coupon usage
        if (coupon && discountInPesewas > 0) {
          // Re-check the limit at write time so concurrent orders can't overrun it
          const { code } = coupon;
          const current = await tx.coupon.findUnique({
            where: { code },
            select: { usageLimit: true },
          });
          const { count } = await tx.coupon.updateMany({
            where: {
              code,
              ...(current?.usageLimit ? { usageCount: { lt: current.usageLimit } } : {}),
            },
            data: { usageCount: { increment: 1 } },
          });
          if (count === 0) {
            throw new ApiError(400, 'This coupon has reached its usage limit.');
          }
        }

        // 7f. Clear cart
        await cartService.clearCart(userId, sessionId);

        return newOrder;
      },
      { timeout: 15000 },
    );

    // ────────── 7.5 Process Low Stock Alerts asynchronously ──────────
    Promise.all(lowStockAlerts.map(alert => emailService.sendLowStockAlertEmail(alert))).catch(err => {
      console.error('Failed to send low stock alert emails:', err);
    });

    // ────────── 8. Paystack payment (mobile money or card) ──────────

    let paymentUrl: string | null = null;
    let reference: string | null = null;
    let accessCode: string | null = null;
    let checkout: 'popup' | 'redirect' | null = null;

    if (orderData.paymentMethod !== 'CASH_ON_DELIVERY') {
      try {
        const started = await paymentService.startPaystackPayment(order.id, {
          channel: orderData.paymentMethod === 'CARD' ? 'card' : 'mobile_money',
        });
        paymentUrl = started.authorizationUrl;
        reference = started.reference;
        accessCode = started.accessCode;
        checkout = started.checkout;
      } catch (paymentError: any) {
        // The order is kept: the customer can pay from the order's page until it expires
        console.error('Paystack init failed:', paymentError.message);
      }
    }

    // Sellers hear about a paid order once the money arrives (webhook.routes.ts);
    // a cash-on-delivery order is theirs to prepare now.
    if (orderData.paymentMethod === 'CASH_ON_DELIVERY') {
      emailSellersNewOrder(order.id).catch((err) => console.error('Seller order emails failed:', err));
    }

    // ────────── 9. Send order confirmation email (non-blocking) ──────────

    this.sendOrderConfirmation(order, orderData, cart.items, totalShippingFeeInPesewas).catch(
      (err) => console.error('Order confirmation email failed:', err),
    );

    return {
      order: { ...order, totalInCedis: order.totalInPesewas / 100 },
      paymentUrl,
      reference,
      accessCode,
      checkout,
    };
  }

  // ━━━━━━━━ Private helpers ━━━━━━━━

  private async sendOrderConfirmation(
    order: any,
    orderData: CreateOrderInput,
    cartItems: any[],
    totalShipping: number,
  ): Promise<void> {
    const items = cartItems.map((item) => ({
      name: item.product.name,
      quantity: item.quantity,
      price: `₵${(((item.variant?.priceInPesewas || item.product.priceInPesewas) * item.quantity) / 100).toFixed(2)}`,
      image: item.product.images?.[0]?.url || undefined,
      sellerName: item.product.seller?.businessName || platformName(),
    }));

    await emailService.sendOrderConfirmationEmail({
      to: orderData.customerEmail,
      customerName: orderData.shippingFullName,
      orderNumber: order.orderNumber,
      orderDate: new Date().toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Africa/Accra',
      }),
      totalAmount: `₵${(order.totalInPesewas / 100).toFixed(2)}`,
      subtotal: `₵${(order.subtotalInPesewas / 100).toFixed(2)}`,
      shippingFee: `₵${(totalShipping / 100).toFixed(2)}`,
      paymentMethod: orderData.paymentMethod,
      paymentStatus:
        orderData.paymentMethod === 'CASH_ON_DELIVERY' ? 'Cash on Delivery' : 'Pending',
      items,
      deliveryName: orderData.shippingFullName,
      deliveryAddress: orderData.shippingStreetAddress,
      deliveryCity: orderData.shippingCity,
      deliveryRegion: orderData.shippingRegion,
      deliveryPhone: orderData.shippingPhone,
    });
  }
}

export const orderService = new OrderService();

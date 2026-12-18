import prisma from '../config/database.js';
import { config } from '../config/env.js';
import { emailService } from './email.service.js';
import { PLATFORM_SELLER_SLUG } from './branding.service.js';

const cedis = (pesewas: number) => `₵${(pesewas / 100).toFixed(2)}`;

/** Email each seller their part of a new order, unless they switched these emails off. */
export async function emailSellersNewOrder(orderId: string): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { firstName: true } },
      sellerOrders: {
        where: { seller: { emailNewOrders: true } },
        include: { items: true, seller: { select: { businessName: true, slug: true, user: { select: { email: true } } } } },
      },
    },
  });
  for (const part of order?.sellerOrders ?? []) {
    await emailService
      .sendNewOrderSellerEmail({
        // The platform's own store hangs off whichever account ordered from it first.
        to: part.seller.slug === PLATFORM_SELLER_SLUG ? config.adminEmail : part.seller.user.email,
        sellerName: part.seller.businessName,
        orderNumber: order!.orderNumber,
        customerName: order!.user?.firstName || order!.shippingFullName,
        customerRegion: order!.shippingRegion,
        orderTotal: cedis(part.totalInPesewas),
        payoutAmount: cedis(part.payoutAmountInPesewas),
        items: part.items.map((item) => ({
          name: item.productName,
          quantity: item.quantity,
          sku: item.productSku || undefined,
        })),
        deliveryName: order!.shippingFullName,
        deliveryAddress: order!.shippingStreetAddress,
        deliveryCity: order!.shippingCity,
        deliveryRegion: order!.shippingRegion,
        deliveryPhone: order!.shippingPhone,
      })
      .catch((e) => console.error(`[seller] New order email for ${order!.orderNumber} failed:`, e));
  }
}

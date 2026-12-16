
import { Router, Request, Response, NextFunction } from 'express';
import prisma from '../config/database.js';
import { optionalAuth } from '../middleware/auth.middleware.js';
import { deliveryService } from '../services/delivery.service.js';
import { cartService } from '../services/cart.service.js';
import { applyCoupon } from '../services/coupon.service.js';
import { ApiError } from '../middleware/error.middleware.js';

const router = Router();

/**
 * POST /api/checkout/calculate
 * Calculate totals including delivery fees per seller.
 * This is purely a preview — actual order creation goes through POST /api/orders.
 */
router.post(
  '/calculate',
  optionalAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { shippingRegion, shippingCity } = req.body;
      const userId = (req as any).user?.id || null;
      const sessionId = req.headers['x-session-id'] as string || req.body.sessionId;
      
      const cart = await cartService.getCart(userId, sessionId);
      
      if (!cart || cart.items.length === 0) {
        return res.json({ success: true, data: { subtotal: 0, shipping: 0, total: 0, sellers: [] } });
      }

      // Fetch seller info + product weight for delivery calc
      const productIds = cart.items.map((i: any) => i.productId);
      const products = await prisma.product.findMany({
          where: { id: { in: productIds } },
          include: { seller: { select: { id: true, ghanaRegion: true, businessAddress: true } } } 
      });

      let subtotal = 0;
      let totalShipping = 0;
      const sellerGroups: Record<string, {
        items: { quantity: number; weightInGrams: number | null; deliveryFeeInPesewas: number | null }[];
        region: string;
        city: string;
        subtotal: number;
      }> = {};

      for (const item of cart.items) {
          const product = products.find(p => p.id === item.productId);
          if (!product) continue;
          
          const sellerId = product.sellerId || 'PLATFORM';
          if (!sellerGroups[sellerId]) {
              sellerGroups[sellerId] = { 
                  items: [], 
                  region: product.seller?.ghanaRegion || '',
                  city: product.seller?.businessAddress || '',
                  subtotal: 0,
              };
          }
          sellerGroups[sellerId].items.push({
              quantity: item.quantity,
              weightInGrams: product.weightInGrams,
              deliveryFeeInPesewas: product.deliveryFeeInPesewas,
          });
          // Same price as order creation: an option's own price wins
          const itemTotal = ((item as any).variant?.priceInPesewas || product.priceInPesewas) * item.quantity;
          sellerGroups[sellerId].subtotal += itemTotal;
          subtotal += itemTotal;
      }

      const sellerBreakdown = [];
      for (const [sellerId, group] of Object.entries(sellerGroups)) {
          const result = deliveryService.calculateSellerGroupFee({
              items: group.items,
              sellerRegion: group.region,
              sellerCity: group.city,
              buyerRegion: shippingRegion || '',
              buyerCity: shippingCity || '',
          });
          
          totalShipping += result.feeInPesewas;
          sellerBreakdown.push({
              sellerId,
              subtotal: group.subtotal,
              shipping: result.feeInPesewas,
              shippingInCedis: result.feeInCedis,
              // Seller-set flat fees vs. the distance/weight fee for the other items
              flatFeeInPesewas: result.manualFeeInPesewas,
              calculatedFeeInPesewas: result.calculatedFeeInPesewas,
              total: group.subtotal + result.feeInPesewas,
              zone: result.zone,
              zoneName: result.zoneName,
              estimatedDays: result.estimatedDays,
          });
      }

      // A code that can't be used doesn't fail the preview: the shopper still
      // needs the delivery fee, plus the reason next to the coupon field.
      let coupon: { code: string; discountInPesewas: number } | null = null;
      let couponError: string | null = null;
      if (typeof req.body.couponCode === 'string' && req.body.couponCode.trim()) {
        try {
          const applied = await applyCoupon(
            req.body.couponCode.slice(0, 50),
            new Map(Object.entries(sellerGroups).map(([sellerId, group]) => [sellerId, group.subtotal])),
          );
          coupon = { code: applied.code, discountInPesewas: applied.discountInPesewas };
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;
          couponError = error.message;
        }
      }
      const discount = coupon?.discountInPesewas ?? 0;
      const total = subtotal - discount + totalShipping;

      res.json({
        success: true,
        data: {
            subtotal,
            shipping: totalShipping,
            discount,
            coupon,
            couponError,
            total,
            sellers: sellerBreakdown,
            subtotalInCedis: subtotal / 100,
            shippingInCedis: totalShipping / 100,
            discountInCedis: discount / 100,
            totalInCedis: total / 100
        }
      });

    } catch (error) {
      next(error);
    }
  }
);

export default router;


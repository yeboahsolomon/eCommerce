import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import prisma from '../config/database.js';
import { validate } from '../middleware/validate.middleware.js';
import { authenticate, optionalAuth } from '../middleware/auth.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { createOrderSchema, CreateOrderInput } from '../utils/validators.js';
import { orderService } from '../services/order.service.js';
import { closeUnpaidOrder } from '../services/order-stock.service.js';
import { disputeService } from '../services/dispute.service.js';
import { returnService } from '../services/return.service.js';
import { reportLimiter, trackLimiter } from '../middleware/rate-limit.middleware.js';

const router = Router();

/**
 * POST /api/orders
 * Create new order from cart (ACID Transaction)
 * Delegates to OrderService for all business logic.
 */
router.post(
  '/',
  optionalAuth,
  validate(createOrderSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orderData = req.body as CreateOrderInput;
      const userId = (req as any).user?.id || null;
      const sessionId = req.headers['x-session-id'] as string || req.body.sessionId;

      const result = await orderService.createOrder(userId, sessionId, orderData);

      const message = result.paymentUrl
        ? 'Order placed! Redirecting to payment...'
        : result.reference === null && orderData.paymentMethod !== 'CASH_ON_DELIVERY'
          ? 'Order placed but payment initialization failed. You can retry payment from your orders page.'
          : 'Order placed successfully!';

      res.status(201).json({
        success: true,
        message,
        data: {
          order: result.order,
          paymentUrl: result.paymentUrl,
          reference: result.reference,
          accessCode: result.accessCode,
          checkout: result.checkout,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/orders/track/:orderNumber
 * Public: track an order by order number (no auth required)
 */
router.get(
  '/track/:orderNumber',
  trackLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Anyone with the number can open this, so nothing here may identify the
      // buyer: no name, street, phone or payment details. Those are in GET /:id.
      const order = await prisma.order.findUnique({
        where: { orderNumber: req.params.orderNumber },
        select: {
          orderNumber: true,
          status: true,
          totalInPesewas: true,
          shippingCity: true,
          shippingRegion: true,
          createdAt: true,
          updatedAt: true,
          items: {
            select: {
              id: true,
              productName: true,
              variantName: true,
              productImage: true,
              quantity: true,
              unitPriceInPesewas: true,
            },
          },
        },
      });

      if (!order) {
        throw new ApiError(404, 'Order not found. Please check the order number and try again.');
      }

      res.json({ success: true, data: { order } });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/orders
 * Get user's order history
 */
router.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page = '1', limit = '10', status } = req.query;
      
      const pageNum = parseInt(page as string, 10);
      const limitNum = Math.min(parseInt(limit as string, 10), 50);
      const skip = (pageNum - 1) * limitNum;
      
      const [orders, total] = await Promise.all([
        prisma.order.findMany({
          where: { 
            userId: req.user!.id,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ...(status && status !== 'ALL' ? { status: { in: (status as string).split(',') as any } } : {}),
          },
          include: {
            payment: {
              select: {
                status: true,
                method: true,
              },
            },
            sellerOrders: { // Include sub-order status?
               select: { status: true, id: true }
            },
            items: { select: { quantity: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: limitNum,
        }),
        prisma.order.count({ 
          where: { 
            userId: req.user!.id,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ...(status && status !== 'ALL' ? { status: { in: (status as string).split(',') as any } } : {}),
          } 
        }),
      ]);
      
      res.json({
        success: true,
        data: {
          orders: orders.map(({ items, ...order }) => ({
            ...order,
            itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
            totalInCedis: order.totalInPesewas / 100,
          })),
          pagination: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/orders/:id
 * Get single order details
 */
router.get(
  '/:id',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      
      const order = await prisma.order.findFirst({
        where: {
          OR: [
            { id, userId: req.user!.id },
            { orderNumber: id, userId: req.user!.id },
          ],
        },
        include: {
          items: true,
          payment: true,
          sellerOrders: {
            include: {
               seller: { select: { businessName: true, slug: true } },
               returnRequests: {
                 select: {
                   id: true, status: true, reason: true, sellerNote: true, refundInPesewas: true, createdAt: true,
                   items: { select: { orderItemId: true, quantity: true } },
                 },
                 orderBy: { createdAt: 'desc' },
               },
            }
          },
          disputes: {
            select: { id: true, sellerId: true, reason: true, status: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
          },
        },
      });
      
      if (!order) {
        throw new ApiError(404, 'Order not found.');
      }
      
      res.json({
        success: true,
        data: {
          order: {
            ...order,
            totalInCedis: order.totalInPesewas / 100,
            subtotalInCedis: order.subtotalInPesewas / 100,
            discountInCedis: order.discountInPesewas / 100,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/orders/:id/disputes
 * Report a problem with one seller's part of an order
 */
const disputeSchema = z.object({
  sellerOrderId: z.string().min(1),
  reason: z.string().trim().min(1, 'Choose a reason').max(100),
  description: z.string().trim().min(10, 'Tell us a little more about what went wrong').max(2000),
});

router.post(
  '/:id/disputes',
  authenticate,
  reportLimiter,
  validate(disputeSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dispute = await disputeService.open(req.user!.id, req.params.id, req.body);
      res.status(201).json({ success: true, message: 'Problem reported. We will look into it.', data: { dispute } });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/orders/:id/returns
 * Ask to send back items from one seller's part of a delivered order
 */
const returnSchema = z.object({
  sellerOrderId: z.string().min(1),
  reason: z.string().trim().min(1, 'Choose a reason').max(100),
  details: z.string().trim().min(10, 'Tell the seller a little more').max(2000),
  items: z.array(z.object({ orderItemId: z.string().min(1), quantity: z.number().int().positive() }))
    .min(1, 'Choose the items to return').max(100),
});

router.post(
  '/:id/returns',
  authenticate,
  reportLimiter,
  validate(returnSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id, status } = await returnService.request(req.user!.id, req.params.id, req.body);
      res.status(201).json({
        success: true,
        message: 'Return requested. We will tell you when the seller answers.',
        data: { id, status },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/orders/:id/returns/:returnId/cancel
 */
router.post('/:id/returns/:returnId/cancel', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await returnService.cancel(req.user!.id, req.params.id, req.params.returnId);
    res.json({ success: true, message: 'Return cancelled', data: null });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/orders/:id/cancel
 * Cancel an order
 */
router.post(
  '/:id/cancel',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const userId = req.user!.id;

      const order = await prisma.order.findFirst({
        where: { id, userId },
        include: { payment: true }
      });

      if (!order) {
        throw new ApiError(404, 'Order not found');
      }

      if (order.status !== 'PENDING' && order.status !== 'PAYMENT_PENDING') {
        throw new ApiError(400, 'Order cannot be cancelled at this stage');
      }

      // Guarded transition + stock release (variant-aware, runs only once)
      const cancelled = await closeUnpaidOrder(id, 'CANCELLED', 'Order cancelled', { userId });
      if (!cancelled) {
        throw new ApiError(400, 'Order cannot be cancelled at this stage');
      }

      res.json({
        success: true,
        message: 'Order cancelled successfully'
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;

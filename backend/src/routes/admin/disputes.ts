import { Router } from 'express';
import { DisputeStatus, FlagStatus } from '@prisma/client';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { logAction } from '../../middleware/adminLogger.js';
import { validate } from '../../middleware/validate.middleware.js';
import { clearProductCaches } from '../../services/product.service.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { disputeService } from '../../services/dispute.service.js';

const router = Router();

const MAX_ROWS = 200;

// ==================== ORDER DISPUTES ====================

router.get('/', asyncHandler(async (_req, res) => {
  const disputes = await prisma.dispute.findMany({
    include: {
      order: { select: { orderNumber: true } },
      user: { select: { firstName: true, lastName: true } },
      seller: { select: { businessName: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: MAX_ROWS,
  });

  res.json({
    success: true,
    data: disputes.map((d) => ({
      id: d.id,
      orderId: d.orderId,
      orderNumber: d.order.orderNumber,
      customerId: d.userId,
      customerName: `${d.user.firstName} ${d.user.lastName}`,
      sellerId: d.sellerId,
      sellerName: d.seller.businessName,
      reason: d.reason,
      description: d.description,
      status: d.status,
      date: d.createdAt.toISOString(),
    })),
  });
}));

router.put(
  '/:id/status',
  validate(z.object({ status: z.nativeEnum(DisputeStatus) })),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body as { status: DisputeStatus };
    const dispute = await disputeService.setStatus(id, status);
    logAction(req, 'UPDATE_DISPUTE_STATUS', 'dispute', id, { status });
    res.json({ success: true, data: dispute });
  }),
);

// ==================== FLAGGED PRODUCTS ====================

router.get('/flagged-products', asyncHandler(async (_req, res) => {
  const flagged = await prisma.flaggedProduct.findMany({
    include: {
      product: { select: { name: true, isActive: true, seller: { select: { businessName: true } } } },
      user: { select: { firstName: true, lastName: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: MAX_ROWS,
  });

  res.json({
    success: true,
    data: flagged.map((f) => ({
      id: f.id,
      productName: f.product.name,
      productId: f.productId,
      productVisible: f.product.isActive,
      sellerName: f.product.seller?.businessName || 'Unknown Seller',
      reportedBy: f.user ? `${f.user.firstName} ${f.user.lastName}` : 'Anonymous',
      reason: f.reason,
      description: f.description,
      status: f.status,
      date: f.createdAt.toISOString(),
    })),
  });
}));

router.put(
  '/flagged-products/:id/status',
  validate(z.object({ status: z.nativeEnum(FlagStatus) })),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body as { status: FlagStatus };
    const { report: flagged, hidden } = await prisma.$transaction(async (tx) => {
      const report = await tx.flaggedProduct.update({ where: { id }, data: { status } });
      // Acting on a report takes the product off the store. Only an admin can restore it, in Products.
      const hidden = status === 'ACTION_TAKEN'
        ? await tx.product.update({
            where: { id: report.productId },
            data: { isActive: false, hiddenByAdmin: true },
            select: { id: true, slug: true, sku: true },
          })
        : null;
      return { report, hidden };
    });
    if (hidden) await clearProductCaches(hidden);
    logAction(req, 'UPDATE_FLAGGED_PRODUCT_STATUS', 'flagged_product', id, { status });
    res.json({ success: true, data: flagged });
  }),
);

export default router;

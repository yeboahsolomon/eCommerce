import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { isBuyable } from '../services/shopper-alerts.service.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';

const router = Router();
const MAX_ALERTS = 100;

const alertSchema = z.object({
  productId: z.string().min(1),
  variantName: z.string().trim().max(200).optional().default(''),
});

/** GET /api/stock-alerts/:productId  Which options of this product the shopper is waiting for. */
router.get('/:productId', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const alerts = await prisma.stockAlert.findMany({
      where: { userId: req.user!.id, productId: req.params.productId },
      select: { variantName: true },
    });
    res.json({ success: true, data: { variantNames: alerts.map((a) => a.variantName) } });
  } catch (error) {
    next(error);
  }
});

/** POST /api/stock-alerts */
router.post('/', authenticate, validate(alertSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { productId, variantName } = req.body as { productId: string; variantName: string };
    const product = await prisma.product.findFirst({
      where: { id: productId, ...VISIBLE_PRODUCT },
      include: { variants: { select: { name: true, stockQuantity: true } } },
    });
    if (!product) throw new ApiError(404, 'Product not found');
    if (variantName && !product.variants.some((v) => v.name === variantName)) {
      throw new ApiError(404, 'Product option not found');
    }
    if (isBuyable(product, variantName)) throw new ApiError(400, 'This item is in stock. You can order it now.');
    if ((await prisma.stockAlert.count({ where: { userId } })) >= MAX_ALERTS) {
      throw new ApiError(400, `You can wait for up to ${MAX_ALERTS} items at a time.`);
    }

    const key = { userId, productId, variantName };
    await prisma.stockAlert.upsert({ where: { userId_productId_variantName: key }, create: key, update: {} });
    res.status(201).json({ success: true, message: 'We will tell you when it is back in stock.', data: null });
  } catch (error) {
    next(error);
  }
});

/** DELETE /api/stock-alerts */
router.delete('/', authenticate, validate(alertSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { productId, variantName } = req.body as { productId: string; variantName: string };
    await prisma.stockAlert.deleteMany({ where: { userId: req.user!.id, productId, variantName } });
    res.json({ success: true, message: 'Alert removed', data: null });
  } catch (error) {
    next(error);
  }
});

export default router;

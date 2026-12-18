import { Router, Request, Response, NextFunction } from 'express';
import { publicCache } from '../middleware/http-cache.middleware.js';
import { z } from 'zod';
import { authenticate, optionalAuth, requireSeller } from '../middleware/auth.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { questionLimiter } from '../middleware/rate-limit.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { questionService } from '../services/question.service.js';
import { queryPage } from '../utils/query-params.js';

const router = Router();

const askSchema = z.object({
  question: z.string().trim().min(5, 'Write a longer question').max(500),
});
const answerSchema = z.object({
  answer: z.string().trim().min(2, 'Write an answer').max(1000),
});

function sellerId(req: Request): string {
  const id = req.user!.sellerProfile?.id;
  if (!id) throw new ApiError(403, 'Seller profile not found');
  return id;
}

/** GET /api/questions/product/:productId */
router.get('/product/:productId', publicCache(60, { personal: true }), optionalAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await questionService.listForProduct(req.params.productId, req.user?.id, queryPage(req, { limit: 10, maxLimit: 50 }));
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

/** POST /api/questions/product/:productId */
router.post(
  '/product/:productId',
  authenticate,
  questionLimiter,
  validate(askSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await questionService.ask(req.user!.id, req.params.productId, req.body.question);
      res.status(201).json({ success: true, message: 'Question sent. We will tell you when the seller answers.', data });
    } catch (error) {
      next(error);
    }
  },
);

/** GET /api/questions/seller?unanswered=true */
router.get('/seller', authenticate, requireSeller, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await questionService.listForSeller(sellerId(req), req.query.unanswered === 'true', queryPage(req));
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

/** PUT /api/questions/:id/answer */
router.put(
  '/:id/answer',
  authenticate,
  requireSeller,
  validate(answerSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await questionService.answer(sellerId(req), req.params.id, req.body.answer);
      res.json({ success: true, message: 'Answer published', data: null });
    } catch (error) {
      next(error);
    }
  },
);

/** DELETE /api/questions/:id  (the shopper's own question) */
router.delete('/:id', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await questionService.remove(req.user!.id, req.params.id);
    res.json({ success: true, message: 'Question deleted', data: null });
  } catch (error) {
    next(error);
  }
});

export default router;

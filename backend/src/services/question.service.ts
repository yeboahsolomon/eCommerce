import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { ApiError } from '../middleware/error.middleware.js';
import { VISIBLE_PRODUCT } from '../utils/product-visibility.js';

type Paging = { page: number; limit: number };

const pages = ({ page, limit }: Paging, total: number) => ({ page, limit, total, pages: Math.ceil(total / limit) });

export const questionService = {
  /** Answered questions, plus the signed-in shopper's own that still wait for an answer. */
  async listForProduct(productId: string, userId: string | undefined, paging: Paging) {
    const where: Prisma.ProductQuestionWhereInput = {
      productId,
      OR: [{ answeredAt: { not: null } }, ...(userId ? [{ userId }] : [])],
    };
    const [rows, total] = await Promise.all([
      prisma.productQuestion.findMany({
        where,
        select: {
          id: true, question: true, answer: true, answeredAt: true, createdAt: true, userId: true,
          user: { select: { firstName: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (paging.page - 1) * paging.limit,
        take: paging.limit,
      }),
      prisma.productQuestion.count({ where }),
    ]);
    return {
      questions: rows.map(({ userId: askerId, user, ...q }) => ({
        ...q,
        askedBy: user.firstName,
        isMine: !!userId && askerId === userId,
      })),
      pagination: pages(paging, total),
    };
  },

  async ask(userId: string, productId: string, question: string) {
    const product = await prisma.product.findFirst({
      where: { id: productId, ...VISIBLE_PRODUCT },
      select: { name: true, seller: { select: { userId: true } } },
    });
    if (!product) throw new ApiError(404, 'Product not found');
    if (!product.seller) throw new ApiError(400, "This product is sold by the store itself. Please contact support with your question.");
    if (product.seller.userId === userId) throw new ApiError(400, "You can't ask a question about your own product.");

    const created = await prisma.productQuestion.create({ data: { userId, productId, question } });
    await prisma.notification.create({
      data: {
        userId: product.seller.userId,
        type: 'SYSTEM',
        title: `New question about ${product.name}`,
        message: question.slice(0, 200),
        linkUrl: '/seller/dashboard/questions',
      },
    });
    return { id: created.id };
  },

  async remove(userId: string, id: string) {
    const { count } = await prisma.productQuestion.deleteMany({ where: { id, userId } });
    if (count === 0) throw new ApiError(404, 'Question not found');
  },

  async listForSeller(sellerId: string, unansweredOnly: boolean, paging: Paging) {
    const where: Prisma.ProductQuestionWhereInput = {
      product: { sellerId },
      ...(unansweredOnly ? { answeredAt: null } : {}),
    };
    const [questions, total, unanswered] = await Promise.all([
      prisma.productQuestion.findMany({
        where,
        select: {
          id: true, question: true, answer: true, answeredAt: true, createdAt: true,
          user: { select: { firstName: true } },
          product: { select: { name: true, slug: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (paging.page - 1) * paging.limit,
        take: paging.limit,
      }),
      prisma.productQuestion.count({ where }),
      prisma.productQuestion.count({ where: { product: { sellerId }, answeredAt: null } }),
    ]);
    return { questions, unanswered, pagination: pages(paging, total) };
  },

  /** Answer, or correct an earlier answer. The shopper is told the first time only. */
  async answer(sellerId: string, id: string, answer: string) {
    const question = await prisma.productQuestion.findFirst({
      where: { id, product: { sellerId } },
      select: { userId: true, product: { select: { name: true, slug: true } } },
    });
    if (!question) throw new ApiError(404, 'Question not found');

    const first = await prisma.productQuestion.updateMany({
      where: { id, answeredAt: null },
      data: { answer, answeredAt: new Date() },
    });
    if (first.count === 0) {
      await prisma.productQuestion.update({ where: { id }, data: { answer } });
      return;
    }
    await prisma.notification.create({
      data: {
        userId: question.userId,
        type: 'SYSTEM',
        title: `Your question about ${question.product.name} was answered`,
        message: answer.slice(0, 200),
        linkUrl: `/product/${question.product.slug}`,
      },
    });
  },
};

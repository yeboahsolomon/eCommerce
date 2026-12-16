import { Router } from 'express';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { logAction } from '../../middleware/adminLogger.js';
import { ApiError } from '../../middleware/error.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { clearAllProductCaches } from '../../services/product.service.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { generateSlug } from '../../utils/helpers.js';
import { createCategorySchema, updateCategorySchema } from '../../utils/validators.js';

const router = Router();

const orderSchema = z.object({ ids: z.array(z.string().max(50)).min(1).max(500) });
const deleteSchema = z.object({ moveProductsTo: z.string().max(50).optional() });

/** Two categories whose names differ only in capitals would look the same to shoppers. */
async function refuseTakenName(name: string, exceptId?: string) {
  const taken = await prisma.category.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId && { id: { not: exceptId } }) },
    select: { id: true },
  });
  if (taken) throw new ApiError(409, 'There is already a category with this name.');
}

/** The store shows two levels: a category and its subcategories. */
async function refuseBadParent(parentId: string, categoryId?: string) {
  if (parentId === categoryId) throw new ApiError(400, "A category can't be inside itself.");
  const parent = await prisma.category.findUnique({ where: { id: parentId }, select: { parentId: true } });
  if (!parent) throw new ApiError(400, 'That parent category no longer exists.');
  if (parent.parentId) throw new ApiError(400, "A subcategory can't have its own subcategories.");
  if (categoryId && (await prisma.category.count({ where: { parentId: categoryId } })) > 0) {
    throw new ApiError(400, 'This category has subcategories, so it has to stay a main category.');
  }
}

async function freeSlug(name: string) {
  const base = generateSlug(name);
  if (!base) throw new ApiError(400, 'The name needs at least one letter from A to Z or a number.');
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await prisma.category.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
}

const nextPosition = async (parentId: string | null) =>
  ((await prisma.category.aggregate({ where: { parentId }, _max: { sortOrder: true } }))._max.sortOrder ?? -1) + 1;

/** Every category, hidden ones too, in the order the store shows them. */
router.get('/', asyncHandler(async (_req, res) => {
  const categories = await prisma.category.findMany({
    select: {
      id: true, name: true, slug: true, description: true, parentId: true, isActive: true,
      _count: { select: { products: true } },
    },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
  res.json({
    success: true,
    data: categories.map(({ _count, ...category }) => ({ ...category, productCount: _count.products })),
  });
}));

router.post('/', validate(createCategorySchema), asyncHandler(async (req, res) => {
  const { name, description, parentId, isActive } = req.body as z.infer<typeof createCategorySchema>;
  await refuseTakenName(name);
  if (parentId) await refuseBadParent(parentId);

  const category = await prisma.category.create({
    data: {
      name,
      slug: await freeSlug(name),
      description: description || null,
      parentId: parentId ?? null,
      isActive,
      sortOrder: await nextPosition(parentId ?? null),
    },
  });
  await clearAllProductCaches();
  logAction(req, 'CREATE_CATEGORY', 'category', category.id, { name });
  res.status(201).json({ success: true, message: 'Category added', data: category });
}));

/** The new order of one group of categories (the main ones, or one category's subcategories). */
router.put('/order', validate(orderSchema), asyncHandler(async (req, res) => {
  const { ids } = req.body as z.infer<typeof orderSchema>;
  await prisma.$transaction(ids.map((id, sortOrder) => prisma.category.updateMany({ where: { id }, data: { sortOrder } })));
  await clearAllProductCaches();
  logAction(req, 'REORDER_CATEGORIES', 'category', ids[0]);
  res.json({ success: true, message: 'Order saved' });
}));

/** The web address (slug) stays as it was on a rename, so shared links and search results keep working. */
router.put('/:id', validate(updateCategorySchema), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const changes = req.body as z.infer<typeof updateCategorySchema>;
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, 'Category not found.');

  if (changes.name) await refuseTakenName(changes.name, id);
  const moved = changes.parentId !== undefined && changes.parentId !== existing.parentId;
  if (moved && changes.parentId) await refuseBadParent(changes.parentId, id);

  const category = await prisma.category.update({
    where: { id },
    data: {
      ...changes,
      ...(changes.description !== undefined && { description: changes.description || null }),
      ...(moved && { sortOrder: await nextPosition(changes.parentId ?? null) }),
    },
  });
  await clearAllProductCaches();
  logAction(req, 'UPDATE_CATEGORY', 'category', id, { name: category.name, ...changes });
  res.json({ success: true, message: 'Category saved', data: category });
}));

/** Every product needs a category, so products go to another one first. */
router.delete('/:id', validate(deleteSchema), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { moveProductsTo } = req.body as z.infer<typeof deleteSchema>;

  const { name, moved } = await prisma.$transaction(async (tx) => {
    const category = await tx.category.findUnique({
      where: { id },
      select: { name: true, _count: { select: { products: true, children: true } } },
    });
    if (!category) throw new ApiError(404, 'Category not found.');
    if (category._count.children > 0) throw new ApiError(400, 'Delete or move its subcategories first.');
    if (category._count.products > 0) {
      const target = moveProductsTo && moveProductsTo !== id
        ? await tx.category.findUnique({ where: { id: moveProductsTo }, select: { id: true } })
        : null;
      if (!target) throw new ApiError(400, 'Choose another category for its products first.');
      await tx.product.updateMany({ where: { categoryId: id }, data: { categoryId: target.id } });
    }
    await tx.category.delete({ where: { id } });
    return { name: category.name, moved: category._count.products };
  });

  await clearAllProductCaches();
  logAction(req, 'DELETE_CATEGORY', 'category', id, { name, ...(moved > 0 && { productsMoved: moved, movedTo: moveProductsTo }) });
  res.json({ success: true, message: 'Category deleted' });
}));

export default router;

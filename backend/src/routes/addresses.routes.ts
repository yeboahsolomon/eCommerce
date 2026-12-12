import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { ApiError } from '../middleware/error.middleware.js';
import { GHANA_REGIONS } from '../constants/ghana-regions.js';

/**
 * Saved delivery addresses (address book) for the signed-in user.
 *
 *   GET    /api/addresses              list (default first)
 *   POST   /api/addresses              create
 *   PUT    /api/addresses/:id          update
 *   DELETE /api/addresses/:id          delete
 *   PATCH  /api/addresses/:id/default  make default
 *
 * Exactly one address is the default whenever the user has any: the first
 * address becomes the default, and deleting the default promotes the newest.
 */
const router = Router();

const MAX_ADDRESSES = 10;

const ghanaPhone = z
  .string()
  .trim()
  .regex(/^(\+233|0)(23|24|25|54|55|59|27|57|26|56|20|50)\d{7}$/, 'Invalid Ghana phone number (e.g. 0244123456)');

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const addressSchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(40),
  type: z.enum(['HOME', 'WORK', 'OTHER']).optional(),
  fullName: z.string().trim().min(2, 'Recipient name is required').max(100),
  phone: ghanaPhone,
  region: z.enum(GHANA_REGIONS as unknown as [string, ...string[]], { message: 'Choose a valid region' }),
  city: z.string().trim().min(2, 'City is required').max(80),
  area: optionalText(80),
  streetAddress: z.string().trim().min(3, 'Street address or landmark is required').max(200),
  gpsAddress: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}-?\d{3,4}-?\d{3,5}$/, 'GhanaPost GPS looks like GA-183-8164')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  isDefault: z.boolean().optional(),
});

const updateAddressSchema = addressSchema.partial();

const listAddresses = (userId: string) =>
  prisma.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
  });

async function findOwnAddress(userId: string, id: string) {
  const address = await prisma.address.findFirst({ where: { id, userId } });
  if (!address) throw new ApiError(404, 'Address not found.');
  return address;
}

router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const addresses = await listAddresses(req.user!.id);
    res.json({ success: true, data: { addresses } });
  } catch (error) {
    next(error);
  }
});

router.post('/', authenticate, validate(addressSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const data = req.body as z.infer<typeof addressSchema>;

    const count = await prisma.address.count({ where: { userId } });
    if (count >= MAX_ADDRESSES) {
      throw new ApiError(400, `You can save up to ${MAX_ADDRESSES} addresses. Delete one to add another.`);
    }
    const makeDefault = count === 0 || data.isDefault === true;

    const address = await prisma.$transaction(async (tx) => {
      if (makeDefault) {
        await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      }
      return tx.address.create({
        data: { ...data, type: data.type ?? 'HOME', userId, isDefault: makeDefault },
      });
    });

    res.status(201).json({ success: true, message: 'Address saved.', data: { address } });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', authenticate, validate(updateAddressSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const id = String(req.params.id);
    const existing = await findOwnAddress(userId, id);
    const { isDefault, ...data } = req.body as z.infer<typeof updateAddressSchema>;

    const address = await prisma.$transaction(async (tx) => {
      // Unsetting the default directly is not allowed: there must always be one.
      if (isDefault === true && !existing.isDefault) {
        await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      }
      return tx.address.update({
        where: { id },
        data: { ...data, ...(isDefault === true && { isDefault: true }) },
      });
    });

    res.json({ success: true, message: 'Address updated.', data: { address } });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/default', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const id = String(req.params.id);
    await findOwnAddress(userId, id);

    const address = await prisma.$transaction(async (tx) => {
      await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      return tx.address.update({ where: { id }, data: { isDefault: true } });
    });

    res.json({ success: true, message: 'Default address updated.', data: { address } });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const id = String(req.params.id);
    const existing = await findOwnAddress(userId, id);

    await prisma.$transaction(async (tx) => {
      await tx.address.delete({ where: { id } });
      if (existing.isDefault) {
        const next = await tx.address.findFirst({ where: { userId }, orderBy: { updatedAt: 'desc' } });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });

    res.json({ success: true, message: 'Address deleted.' });
  } catch (error) {
    next(error);
  }
});

export default router;

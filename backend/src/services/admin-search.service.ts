import { prisma } from '../config/database.js';

const PER_GROUP = 5;

const contains = (word: string) => ({ contains: word, mode: 'insensitive' as const });

/**
 * One search over everything the admin looks people and orders up by. Every
 * word has to match, in any field: "ama mensah" finds Ama Mensah.
 */
export async function adminSearch(query: string) {
  const text = query.trim().replace(/^#/, '');
  if (text.length < 2) return { orders: [], sellers: [], products: [], users: [] };

  const words = text.split(/\s+/).slice(0, 6);
  // Numbers are stored as 024... or +23324..., and typed either way, with or
  // without spaces: compare what comes after the prefix.
  const digits = text.replace(/[\s()-]/g, '');
  const phone = /^\+?\d{4,}$/.test(digits) ? digits.replace(/^(\+?233|0)/, '') : null;

  const person = (word: string) => [
    { firstName: contains(word) },
    { lastName: contains(word) },
    { email: contains(word) },
  ];

  const [orders, sellers, products, users] = await Promise.all([
    prisma.order.findMany({
      where: {
        OR: [
          {
            AND: words.map((word) => ({
              OR: [
                { orderNumber: contains(word) },
                { customerEmail: contains(word) },
                { shippingFullName: contains(word) },
              ],
            })),
          },
          ...(phone ? [{ customerPhone: { contains: phone } }, { shippingPhone: { contains: phone } }] : []),
        ],
      },
      select: { id: true, orderNumber: true, shippingFullName: true, status: true, totalInPesewas: true },
      orderBy: { createdAt: 'desc' },
      take: PER_GROUP,
    }),
    prisma.sellerProfile.findMany({
      where: {
        OR: [
          {
            AND: words.map((word) => ({
              OR: [{ businessName: contains(word) }, { businessEmail: contains(word) }, { user: { OR: person(word) } }],
            })),
          },
          ...(phone ? [{ user: { phone: { contains: phone } } }] : []),
        ],
      },
      select: { id: true, businessName: true, user: { select: { firstName: true, lastName: true } } },
      orderBy: { businessName: 'asc' },
      take: PER_GROUP,
    }),
    prisma.product.findMany({
      where: { AND: words.map((word) => ({ OR: [{ name: contains(word) }, { sku: contains(word) }] })) },
      select: { id: true, name: true, seller: { select: { businessName: true } } },
      orderBy: { salesCount: 'desc' },
      take: PER_GROUP,
    }),
    prisma.user.findMany({
      where: {
        OR: [{ AND: words.map((word) => ({ OR: person(word) })) }, ...(phone ? [{ phone: { contains: phone } }] : [])],
      },
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: { createdAt: 'desc' },
      take: PER_GROUP,
    }),
  ]);

  return { orders, sellers, products, users };
}

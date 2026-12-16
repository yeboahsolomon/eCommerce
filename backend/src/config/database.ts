import { PrismaClient } from '@prisma/client';

const createClient = () =>
  new PrismaClient({
    // A seller's cost price is private, and products are returned whole in many
    // places. A query that really needs it can pass omit: { costInPesewas: false }.
    // Which rows are sample data is nobody's business but the super admin's.
    omit: {
      product: { costInPesewas: true, isSample: true },
      category: { isSample: true },
      user: { isSample: true },
      coupon: { isSample: true },
    },
    log: process.env.NODE_ENV === 'development'
      ? ['query', 'info', 'warn', 'error']
      : ['error'],
  });

// Use a global variable to maintain a single instance of Prisma Client
const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createClient> | undefined;
};

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;

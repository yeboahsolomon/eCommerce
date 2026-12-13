/**
 * Checkout quote tests (POST /api/checkout/calculate)
 * Uses the real delivery calculator: zone fees, weight, and seller flat fees.
 *
 * Zone base fees: same city ₵8, same region ₵15, adjacent ₵25, moderate ₵38, far ₵55.
 * Greater Accra → Ashanti is zone 4 (₵38); Accra → Tema is zone 2 (₵15).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {
  mockPrisma,
  testUser,
  testProduct,
  getAuthCookie,
  resetAllMocks,
} from './test-helpers.js';

// ==================== MOCKS ====================

vi.mock('../config/database.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

import checkoutRoutes from '../routes/checkout.routes.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

// ==================== APP SETUP ====================

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/checkout', checkoutRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const accraSeller = { id: 'seller1', ghanaRegion: 'Greater Accra', businessAddress: 'Accra' };
const kumasiSeller = { id: 'seller2', ghanaRegion: 'Ashanti', businessAddress: 'Kumasi' };

function product(id: string, overrides: Record<string, unknown> = {}) {
  return {
    ...testProduct,
    id,
    sellerId: accraSeller.id,
    seller: accraSeller,
    weightInGrams: 200,
    deliveryFeeInPesewas: null,
    ...overrides,
  };
}

/** Put these products (with quantities) in the signed-in user's cart. */
function cartWith(lines: { product: ReturnType<typeof product>; quantity: number }[]) {
  mockPrisma.cart.findUnique.mockResolvedValue({
    id: 'cart1',
    userId: testUser.id,
    items: lines.map((l, i) => ({ id: `item${i}`, productId: l.product.id, quantity: l.quantity, product: l.product, variant: null })),
  });
  mockPrisma.product.findMany.mockResolvedValue(lines.map((l) => l.product));
}

const quote = (app: express.Express, shippingRegion: string, shippingCity: string) =>
  request(app)
    .post('/api/checkout/calculate')
    .set('Cookie', getAuthCookie(testUser))
    .send({ shippingRegion, shippingCity });

// ==================== TESTS ====================

describe('POST /api/checkout/calculate', () => {
  let app: express.Express;

  beforeEach(() => {
    resetAllMocks();
    mockPrisma.user.findUnique.mockImplementation(async (args: any) =>
      args.where.id === testUser.id ? testUser : null,
    );
    app = createApp();
  });

  describe('automatic delivery fees', () => {
    it('charges the cross-region zone fee', async () => {
      cartWith([{ product: product('p1'), quantity: 2 }]);

      const res = await quote(app, 'Ashanti', 'Kumasi');

      expect(res.status).toBe(200);
      expect(res.body.data.shipping).toBe(3800); // zone 4
      expect(res.body.data.shippingInCedis).toBe(38);
      expect(res.body.data.subtotal).toBe(testProduct.priceInPesewas * 2);
      expect(res.body.data.sellers[0].zone).toBe(4);
    });

    it('charges less within the same region', async () => {
      cartWith([{ product: product('p1'), quantity: 2 }]);

      const res = await quote(app, 'Greater Accra', 'Tema');

      expect(res.status).toBe(200);
      expect(res.body.data.shipping).toBe(1500); // zone 2
    });

    it('adds a weight surcharge for heavy cross-region packages', async () => {
      // 3 × 2 kg = 6 kg → 4 kg over the free 2 kg, zone 4 charges ₵3/kg
      cartWith([{ product: product('p1', { weightInGrams: 2000 }), quantity: 3 }]);

      const res = await quote(app, 'Ashanti', 'Kumasi');

      expect(res.body.data.shipping).toBe(3800 + 4 * 300);
    });

    it('charges each seller separately', async () => {
      cartWith([
        { product: product('p1'), quantity: 1 },
        { product: product('p2', { sellerId: kumasiSeller.id, seller: kumasiSeller }), quantity: 1 },
      ]);

      const res = await quote(app, 'Ashanti', 'Kumasi');

      // Accra seller → Kumasi: zone 4 (₵38); Kumasi seller → Kumasi: same city (₵8)
      expect(res.body.data.shipping).toBe(3800 + 800);
      expect(res.body.data.sellers).toHaveLength(2);
    });
  });

  describe('seller flat delivery fee', () => {
    it('charges exactly the flat fee: no zone, weight or quantity extra', async () => {
      // Heavy, far, and several units: the automatic fee would be far higher
      cartWith([{ product: product('p1', { deliveryFeeInPesewas: 1234, weightInGrams: 10000 }), quantity: 3 }]);

      const res = await quote(app, 'Upper West', 'Wa');

      expect(res.status).toBe(200);
      expect(res.body.data.shipping).toBe(1234);
      expect(res.body.data.sellers[0].flatFeeInPesewas).toBe(1234);
      expect(res.body.data.sellers[0].calculatedFeeInPesewas).toBe(0);
    });

    it('treats a flat fee of 0 as free delivery', async () => {
      cartWith([{ product: product('p1', { deliveryFeeInPesewas: 0 }), quantity: 1 }]);

      const res = await quote(app, 'Ashanti', 'Kumasi');

      expect(res.body.data.shipping).toBe(0);
    });

    it('adds the flat fees of two flat-fee products, once each', async () => {
      cartWith([
        { product: product('p1', { deliveryFeeInPesewas: 1000 }), quantity: 2 },
        { product: product('p2', { deliveryFeeInPesewas: 500 }), quantity: 4 },
      ]);

      const res = await quote(app, 'Ashanti', 'Kumasi');

      expect(res.body.data.shipping).toBe(1500);
    });

    it('prices other products from the same seller automatically, on their own', async () => {
      cartWith([
        { product: product('p1', { deliveryFeeInPesewas: 1234 }), quantity: 1 },
        { product: product('p2'), quantity: 1 }, // no flat fee
      ]);

      const res = await quote(app, 'Ashanti', 'Kumasi');

      // ₵12.34 flat fee + zone 4 fee for the other product only
      expect(res.body.data.shipping).toBe(1234 + 3800);
      expect(res.body.data.sellers[0].flatFeeInPesewas).toBe(1234);
      expect(res.body.data.sellers[0].calculatedFeeInPesewas).toBe(3800);
    });
  });

  it('handles an empty cart', async () => {
    mockPrisma.cart.findUnique.mockResolvedValue(null);

    const res = await quote(app, 'Greater Accra', 'Tema');

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(0);
  });
});

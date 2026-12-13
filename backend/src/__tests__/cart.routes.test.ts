/**
 * Cart Route Tests (signed-in carts, stored in the database)
 * Tests: stock enforcement on add/update, totals, merging the browser's guest cart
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

import cartRoutes from '../routes/cart.routes.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

// ==================== APP SETUP ====================

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/cart', cartRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const CART_ID = 'cltest00000000000cart001';
const emptyCart = { id: CART_ID, userId: testUser.id, items: [] };

/** Products keyed by id; product.findUnique answers from this table. */
function useProducts(...products: any[]) {
  mockPrisma.product.findUnique.mockImplementation(async (args: any) => {
    const found = products.find((p) => p.id === args.where.id);
    return found ? { variants: [], ...found } : null;
  });
}

// ==================== TESTS ====================

describe('Cart Routes', () => {
  let app: express.Express;
  let cookie: string;

  beforeEach(() => {
    resetAllMocks();
    // Auth middleware looks the user up by id
    mockPrisma.user.findUnique.mockImplementation(async (args: any) =>
      args.where.id === testUser.id ? testUser : null,
    );
    mockPrisma.cart.findUnique.mockResolvedValue(emptyCart);
    mockPrisma.cart.update.mockResolvedValue(emptyCart);
    mockPrisma.cartItem.findFirst.mockResolvedValue(null);
    mockPrisma.cartItem.create.mockResolvedValue({});
    mockPrisma.cartItem.update.mockResolvedValue({});
    cookie = getAuthCookie(testUser);
    app = createApp();
  });

  describe('POST /api/cart/items', () => {
    it('should reject adding an out-of-stock item', async () => {
      useProducts({ ...testProduct, stockQuantity: 0 });

      const res = await request(app)
        .post('/api/cart/items')
        .set('Cookie', cookie)
        .send({ productId: testProduct.id, quantity: 1 });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('out of stock');
      expect(mockPrisma.cartItem.create).not.toHaveBeenCalled();
    });

    it('should reject adding more than is in stock, counting what is already in the cart', async () => {
      useProducts({ ...testProduct, stockQuantity: 5 });
      mockPrisma.cartItem.findFirst.mockResolvedValue({ id: 'item1', cartId: CART_ID, productId: testProduct.id, variantId: null, quantity: 3 });

      const res = await request(app)
        .post('/api/cart/items')
        .set('Cookie', cookie)
        .send({ productId: testProduct.id, quantity: 3 }); // 3 + 3 > 5

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Insufficient stock');
      expect(res.body.message).toContain('5');
      expect(mockPrisma.cartItem.update).not.toHaveBeenCalled();
    });

    it('should return 404 for an inactive product', async () => {
      useProducts({ ...testProduct, isActive: false });

      const res = await request(app)
        .post('/api/cart/items')
        .set('Cookie', cookie)
        .send({ productId: testProduct.id, quantity: 1 });

      expect(res.status).toBe(404);
    });

    it('should ignore stock when the product allows backorders', async () => {
      useProducts({ ...testProduct, stockQuantity: 0, allowBackorder: true });

      const res = await request(app)
        .post('/api/cart/items')
        .set('Cookie', cookie)
        .send({ productId: testProduct.id, quantity: 2 });

      expect(res.status).toBe(201);
      expect(mockPrisma.cartItem.create).toHaveBeenCalled();
    });

    it('should add the item and return cart totals at current prices', async () => {
      useProducts(testProduct);
      const existingItem = { id: 'item1', productId: testProduct.id, quantity: 2, product: testProduct, variant: null };
      const newItem = { id: 'item2', productId: 'clother0000000000product', quantity: 1, product: { priceInPesewas: 50000 }, variant: null };
      mockPrisma.cart.findUnique
        .mockResolvedValueOnce(emptyCart) // addItemToDb: find cart
        .mockResolvedValueOnce({ ...emptyCart, items: [existingItem, newItem] }); // getDbCart

      const res = await request(app)
        .post('/api/cart/items')
        .set('Cookie', cookie)
        .send({ productId: testProduct.id, quantity: 2 });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(mockPrisma.cartItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ productId: testProduct.id, quantity: 2, priceAtAddInPesewas: testProduct.priceInPesewas }),
      });
      expect(res.body.data.cart.itemCount).toBe(3);
      expect(res.body.data.cart.totalInPesewas).toBe(2 * testProduct.priceInPesewas + 50000);
    });
  });

  describe('PUT /api/cart/items/:id', () => {
    it('should reject a quantity above the available stock', async () => {
      useProducts({ ...testProduct, stockQuantity: 2 });
      mockPrisma.cartItem.findFirst.mockResolvedValue({ id: 'item1', cartId: CART_ID, productId: testProduct.id, variantId: null, quantity: 1 });

      const res = await request(app)
        .put('/api/cart/items/item1')
        .set('Cookie', cookie)
        .send({ quantity: 5 });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Only 2 available');
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('should return 404 for an item that is not in the cart', async () => {
      const res = await request(app)
        .put('/api/cart/items/missing')
        .set('Cookie', cookie)
        .send({ quantity: 1 });

      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/cart/merge', () => {
    const otherProduct = { ...testProduct, id: 'clother0000000000product', stockQuantity: 2 };

    it('should merge guest items, adding only what is left in stock', async () => {
      useProducts(testProduct, otherProduct);

      const res = await request(app)
        .post('/api/cart/merge')
        .set('Cookie', cookie)
        .send({
          items: [
            { productId: testProduct.id, quantity: 1 },
            { productId: otherProduct.id, quantity: 5 }, // only 2 in stock
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.notAdded).toEqual([]);
      const created = mockPrisma.cartItem.create.mock.calls.map((c: any) => [c[0].data.productId, c[0].data.quantity]);
      expect(created).toEqual([
        [testProduct.id, 1],
        [otherProduct.id, 2],
      ]);
    });

    it('should report items that are no longer available', async () => {
      useProducts({ ...otherProduct, isActive: false });

      const res = await request(app)
        .post('/api/cart/merge')
        .set('Cookie', cookie)
        .send({ items: [{ productId: otherProduct.id, quantity: 1 }] });

      expect(res.status).toBe(200);
      expect(res.body.data.notAdded).toEqual([otherProduct.id]);
      expect(mockPrisma.cartItem.create).not.toHaveBeenCalled();
    });

    it('should return the current cart when there is nothing to merge', async () => {
      const res = await request(app)
        .post('/api/cart/merge')
        .set('Cookie', cookie)
        .send({ items: [] });

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Nothing to merge');
    });

    it('should require authentication', async () => {
      const res = await request(app).post('/api/cart/merge').send({ items: [] });
      expect(res.status).toBe(401);
    });
  });
});

/**
 * Order Transaction Tests
 * Tests: ACID order creation, stock decrement, coupon, pagination
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {
  mockPrisma,
  testUser,
  testCart,
  testOrder,
  getAuthCookie,
  resetAllMocks,
} from './test-helpers.js';

// ==================== MOCKS ====================

vi.mock('../config/database.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

import orderRoutes from '../routes/orders.routes.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';

// ==================== APP SETUP ====================

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/orders', orderRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

// Cart whose product belongs to a seller in Greater Accra
const sellerCart = {
  ...testCart,
  items: testCart.items.map((item) => ({
    ...item,
    variant: null,
    product: {
      ...item.product,
      sellerId: 'cltest0000000000seller01',
      weightInGrams: 500,
      deliveryFeeInPesewas: null,
      seller: {
        id: 'cltest0000000000seller01',
        businessName: 'Test Shop',
        businessEmail: 'shop@test.com',
        ghanaRegion: 'Greater Accra',
        businessAddress: 'Accra',
        commissionRate: 5,
      },
    },
  })),
};

const validOrderPayload = {
  shippingFullName: 'Kwame Asante',
  shippingPhone: '0241234567',
  shippingRegion: 'Greater Accra',
  shippingCity: 'Accra',
  shippingArea: 'Osu',
  shippingStreetAddress: '10 Oxford Street, near Osu Castle',
  shippingGpsAddress: 'GA-183-8164',
  customerEmail: 'buyer@test.com',
  customerPhone: '0241234567',
  paymentMethod: 'CASH_ON_DELIVERY',
  deliveryMethod: 'standard',
};

// ==================== TESTS ====================

describe('Order Routes', () => {
  let app: express.Express;

  beforeEach(() => {
    resetAllMocks();
    app = createApp();

    // Default: user lookup succeeds for auth middleware
    mockPrisma.user.findUnique.mockResolvedValue(testUser);

    // Order-creation plumbing inside the transaction
    mockPrisma.sellerOrder.create.mockResolvedValue({ id: 'so1' });
    mockPrisma.orderItem.createMany.mockResolvedValue({ count: 1 });
    mockPrisma.product.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.product.findUnique.mockResolvedValue({ stockQuantity: 8 });
    mockPrisma.cart.findUnique.mockResolvedValue(sellerCart);
  });

  // ===== CREATE ORDER =====

  describe('POST /api/orders', () => {
    describe('pay on delivery limits (admin Settings)', () => {
      beforeEach(() => {
        mockPrisma.$transaction.mockImplementation(async (callback: Function) => callback(mockPrisma));
      });

      it('refuses it when the admin turned it off', async () => {
        mockPrisma.platformSettings.findUnique.mockResolvedValue({ payOnDeliveryEnabled: false, payOnDeliveryMaxInPesewas: null });
        const res = await request(app).post('/api/orders').set('Cookie', getAuthCookie(testUser)).send(validOrderPayload);
        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/isn't available right now/);
        expect(mockPrisma.order.create).not.toHaveBeenCalled();
      });

      it('refuses it above the largest order total allowed', async () => {
        mockPrisma.platformSettings.findUnique.mockResolvedValue({ payOnDeliveryEnabled: true, payOnDeliveryMaxInPesewas: 100_000 });
        const res = await request(app).post('/api/orders').set('Cookie', getAuthCookie(testUser)).send(validOrderPayload);
        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/orders up to ₵1,000\.00/);
        expect(mockPrisma.order.create).not.toHaveBeenCalled();
      });

      it('leaves paying online alone', async () => {
        mockPrisma.platformSettings.findUnique.mockResolvedValue({ payOnDeliveryEnabled: false, payOnDeliveryMaxInPesewas: null });
        await request(app).post('/api/orders').set('Cookie', getAuthCookie(testUser)).send({ ...validOrderPayload, paymentMethod: 'MOMO_MTN' });
        expect(mockPrisma.platformSettings.findUnique).not.toHaveBeenCalled();
      });
    });

    it('should create an order from cart with snapshot data', async () => {
      // Cart with items (default sellerCart from beforeEach)

      // No coupon
      const createdOrder = {
        ...testOrder,
        status: 'CONFIRMED', // CASH_ON_DELIVERY → auto-confirm
        items: [
          {
            id: 'oi1',
            productName: 'iPhone 15 Pro',
            productSku: 'IP15P-001',
            productImage: '/uploads/iphone.jpg',
            quantity: 2,
            unitPriceInPesewas: 1500000,
            totalPriceInPesewas: 3000000,
          },
        ],
        payment: { id: 'p1', status: 'PENDING', method: 'CASH_ON_DELIVERY' },
      };

      // $transaction receives a callback; we execute it with a mock tx
      mockPrisma.$transaction.mockImplementation(async (callback: Function) => {
        // The callback receives a transaction client (use mockPrisma as the tx)
        return callback(mockPrisma);
      });

      // Inside the transaction:
      mockPrisma.order.create.mockResolvedValue(createdOrder);
      mockPrisma.product.update.mockResolvedValue({ stockQuantity: 8 });
      mockPrisma.cartItem.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.inventoryLog.create.mockResolvedValue({});

      const res = await request(app)
        .post('/api/orders')
        .set('Cookie', getAuthCookie(testUser))
        .send(validOrderPayload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.order).toBeDefined();

      // Verify cart was looked up
      expect(mockPrisma.cart.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: testUser.id },
        })
      );

      // Delivery fee uses the seller's real location (Accra -> Accra, same city),
      // not the "unknown seller" farthest-zone fallback
      const orderData = mockPrisma.order.create.mock.calls[0][0].data;
      expect(orderData.shippingFeeInPesewas).toBe(800);
      expect(mockPrisma.sellerOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sellerId: 'cltest0000000000seller01', shippingFeeInPesewas: 800 }),
        }),
      );
    });

    it('should return 400 if cart is empty', async () => {
      mockPrisma.cart.findUnique.mockResolvedValue({
        ...testCart,
        items: [],
      });

      const res = await request(app)
        .post('/api/orders')
        .set('Cookie', getAuthCookie(testUser))
        .send(validOrderPayload);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 if cart does not exist', async () => {
      mockPrisma.cart.findUnique.mockResolvedValue(null);

      const res = await request(app)
        .post('/api/orders')
        .set('Cookie', getAuthCookie(testUser))
        .send(validOrderPayload);

      expect(res.status).toBe(400);
    });

    it('should apply a valid coupon discount', async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue({
        id: 'coupon1',
        code: 'SAVE10',
        discountType: 'percentage',
        discountValue: 10,
        minOrderInPesewas: null,
        maxDiscountInPesewas: 500000,
        usageLimit: 100,
        usageCount: 5,
        isActive: true,
        startsAt: new Date('2026-01-01'),
        expiresAt: new Date('2027-01-01'),
      });

      mockPrisma.$transaction.mockImplementation(async (callback: Function) => {
        return callback(mockPrisma);
      });

      const createdOrder = {
        ...testOrder,
        discountInPesewas: 300000, // 10% of 3000000
        totalInPesewas: 2700000,
        status: 'CONFIRMED',
        items: [],
        payment: { id: 'p1', status: 'PENDING', method: 'CASH_ON_DELIVERY' },
      };

      mockPrisma.order.create.mockResolvedValue(createdOrder);
      mockPrisma.cartItem.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.coupon.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.inventoryLog.create.mockResolvedValue({});

      const res = await request(app)
        .post('/api/orders')
        .set('Cookie', getAuthCookie(testUser))
        .send({ ...validOrderPayload, couponCode: 'SAVE10' });

      expect(res.status).toBe(201);
      // 10% of 3,000,000, capped at maxDiscount 500,000
      expect(mockPrisma.order.create.mock.calls[0][0].data.discountInPesewas).toBe(300000);
      // Usage is incremented only while under the limit
      expect(mockPrisma.coupon.updateMany).toHaveBeenCalledWith({
        where: { code: 'SAVE10', usageCount: { lt: 100 } },
        data: { usageCount: { increment: 1 } },
      });
      // Coupon was looked up
      expect(mockPrisma.coupon.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { code: 'SAVE10' },
        })
      );
    });

    it('guest checkout reads the session cart, never a user cart', async () => {
      // Guest checkout is supported (optionalAuth). Without a session cart it is empty.
      const res = await request(app)
        .post('/api/orders')
        .send(validOrderPayload);

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/cart is empty/i);
      expect(mockPrisma.cart.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.order.create).not.toHaveBeenCalled();
    });

    it('rejects an order when a coupon is not active yet', async () => {
      mockPrisma.coupon.findUnique.mockResolvedValue({
        id: 'c2', code: 'SOON', discountType: 'fixed', discountValue: 1000,
        minOrderInPesewas: null, maxDiscountInPesewas: null, usageLimit: null, usageCount: 0,
        isActive: true, startsAt: new Date(Date.now() + 86400000), expiresAt: null,
      });

      const res = await request(app)
        .post('/api/orders')
        .set('Cookie', getAuthCookie(testUser))
        .send({ ...validOrderPayload, couponCode: 'SOON' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/not active yet/i);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('should correctly handle concurrent orders and decrement stock atomically', async () => {
      let currentStock = 10;

      // Emulate Postgres: UPDATE ... WHERE stockQuantity >= qty is atomic
      mockPrisma.product.updateMany.mockImplementation(async (args: any) => {
        const need = args.where.stockQuantity?.gte ?? 0;
        if (currentStock < need) return { count: 0 };
        currentStock -= args.data.stockQuantity.decrement;
        return { count: 1 };
      });
      mockPrisma.product.findUnique.mockImplementation(async () => ({ stockQuantity: currentStock }));
      mockPrisma.$transaction.mockImplementation(async (callback: Function) => callback(mockPrisma));
      mockPrisma.order.create.mockResolvedValue({ ...testOrder, status: 'CONFIRMED' });
      mockPrisma.cartItem.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.inventoryLog.create.mockResolvedValue({});

      // Two buyers each want 8 of the 10 units. Both pass the pre-check
      // (stock was 10 when their carts were read); only one may win.
      mockPrisma.cart.findUnique.mockResolvedValue({
        ...sellerCart,
        items: [{ ...sellerCart.items[0], quantity: 8 }],
      });

      const send = () =>
        request(app)
          .post('/api/orders')
          .set('Cookie', getAuthCookie(testUser))
          .send(validOrderPayload);

      const results = await Promise.all([send(), send()]);

      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      const loser = results.find((r) => r.status !== 201)!;
      expect(loser.status).toBe(409);
      expect(loser.body.message).toMatch(/sold out/i);
      expect(currentStock).toBe(2);
    });
  });

  // ===== GET ORDERS =====

  describe('GET /api/orders', () => {
    it('should return paginated order history', async () => {
      mockPrisma.order.findMany.mockResolvedValue([testOrder]);
      mockPrisma.order.count.mockResolvedValue(1);

      const res = await request(app)
        .get('/api/orders')
        .set('Cookie', getAuthCookie(testUser));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orders).toBeInstanceOf(Array);
      expect(res.body.data.pagination).toBeDefined();
      expect(res.body.data.pagination.total).toBe(1);
    });
  });

  // ===== GET ORDER BY ID =====

  describe('GET /api/orders/:id', () => {
    it('should return a single order with items', async () => {
      const orderWithItems = {
        ...testOrder,
        items: [
          {
            id: 'oi1',
            productName: 'iPhone 15 Pro',
            unitPriceInPesewas: 1500000,
            totalPriceInPesewas: 3000000,
            quantity: 2,
          },
        ],
        payment: { status: 'SUCCESS', method: 'CARD' },
      };

      mockPrisma.order.findFirst.mockResolvedValue(orderWithItems);

      const res = await request(app)
        .get(`/api/orders/${testOrder.id}`)
        .set('Cookie', getAuthCookie(testUser));

      expect(res.status).toBe(200);
      expect(res.body.data.order.orderNumber).toBe(testOrder.orderNumber);
    });

    it('should return 404 for non-existent order', async () => {
      mockPrisma.order.findFirst.mockResolvedValue(null);

      const res = await request(app)
        .get('/api/orders/clnonexistent000000001')
        .set('Cookie', getAuthCookie(testUser));

      expect(res.status).toBe(404);
    });
  });
});

/** Payment alerts in the admin dashboard: listing, resolving and refunding. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, mockPaystackService, testSuperAdmin, getAdminCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
vi.mock('../services/paystack.service.js', () => ({ paystackService: mockPaystackService }));

import adminRouter from '../routes/admin/index.js';
import { errorHandler } from '../middleware/error.middleware.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/admin', adminRouter);
app.use(errorHandler);

const ID = 'cltest000000000000alert1';
let alert: Record<string, any>;

const post = (path: string, body: object = {}) =>
  request(app).post(`/api/admin/payment-alerts/${ID}${path}`).set('Cookie', getAdminCookie()).send(body);

describe('Admin payment alerts', () => {
  beforeEach(() => {
    resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockPrisma.superAdmin.findUnique.mockResolvedValue(testSuperAdmin);
    mockPrisma.$transaction.mockImplementation(async (work: any) => (typeof work === 'function' ? work(mockPrisma) : Promise.all(work)));
    mockPaystackService.createRefund.mockResolvedValue(true);

    alert = {
      id: ID, kind: 'DOUBLE_PAYMENT', reference: 'GHM-SECOND', paymentId: 'pay1', orderId: 'o1',
      orderNumber: 'GM-1', amountInPesewas: 5000, message: 'Paid twice', resolvedAt: null, resolution: null,
    };
    mockPrisma.paymentAlert.findUnique.mockImplementation(async () => ({ ...alert }));
    mockPrisma.paymentAlert.findUniqueOrThrow.mockImplementation(async () => ({ ...alert }));
    mockPrisma.paymentAlert.findMany.mockImplementation(async () => [{ ...alert }]);
    mockPrisma.paymentAlert.count.mockResolvedValue(1);
    // Guarded like the database: only an open alert can be claimed
    mockPrisma.paymentAlert.updateMany.mockImplementation(async ({ where, data }: any) => {
      if (where.resolvedAt === null && alert.resolvedAt !== null) return { count: 0 };
      Object.assign(alert, data);
      return { count: 1 };
    });
    mockPrisma.paymentAlert.update.mockImplementation(async ({ data }: any) => Object.assign(alert, data));
  });

  it('lists open alerts, saying which can be refunded', async () => {
    const res = await request(app).get('/api/admin/payment-alerts').set('Cookie', getAdminCookie());
    expect(res.status).toBe(200);
    expect(mockPrisma.paymentAlert.findMany.mock.calls[0][0].where).toEqual({ resolvedAt: null });
    expect(res.body.data).toMatchObject({ open: 1, alerts: [{ id: ID, canRefund: true }] });
  });

  it('marks an alert resolved with a note, and logs it', async () => {
    const res = await post('/resolve', { note: 'Customer asked to keep it as store credit' });
    expect(res.status).toBe(200);
    expect(alert).toMatchObject({ resolvedById: testSuperAdmin.id, resolution: 'Customer asked to keep it as store credit' });
    expect(alert.resolvedAt).toBeInstanceOf(Date);
    expect(mockPrisma.adminLog.create.mock.calls[0][0].data).toMatchObject({ action: 'RESOLVE_PAYMENT_ALERT', targetId: ID });
  });

  it('needs a note to resolve', async () => {
    expect((await post('/resolve', { note: '' })).status).toBe(400);
    expect(alert.resolvedAt).toBeNull();
  });

  it('refunds through Paystack and closes the alert', async () => {
    const res = await post('/refund');
    expect(res.status).toBe(200);
    expect(mockPaystackService.createRefund).toHaveBeenCalledWith('GHM-SECOND');
    expect(alert.resolution).toBe('Refunded through Paystack');
    // The order's own payment is untouched: the second payment was extra money
    expect(mockPrisma.payment.update).not.toHaveBeenCalled();
    expect(mockPrisma.refund.create).not.toHaveBeenCalled();
  });

  it('records the refund on the payment when it was a late payment', async () => {
    alert.kind = 'LATE_REFUND_FAILED';
    await post('/refund');
    expect(mockPrisma.payment.update.mock.calls[0][0]).toMatchObject({ where: { id: 'pay1' }, data: { status: 'REFUNDED' } });
    expect(mockPrisma.refund.create.mock.calls[0][0].data).toMatchObject({ paymentId: 'pay1', amountInPesewas: 5000, gatewayReference: 'GHM-SECOND' });
  });

  it('reopens the alert when Paystack refuses the refund', async () => {
    mockPaystackService.createRefund.mockResolvedValue(false);
    const res = await post('/refund');
    expect(res.status).toBe(502);
    expect(alert.resolvedAt).toBeNull();
  });

  it('never refunds an alert twice', async () => {
    alert.resolvedAt = new Date();
    const res = await post('/refund');
    expect(res.status).toBe(409);
    expect(mockPaystackService.createRefund).not.toHaveBeenCalled();
  });

  it('does not refund a payment Paystack shows as unpaid', async () => {
    alert.kind = 'MISSING_AT_PAYSTACK';
    expect((await post('/refund')).status).toBe(400);
    expect(mockPaystackService.createRefund).not.toHaveBeenCalled();
  });

  it('requires an admin session', async () => {
    expect((await request(app).post(`/api/admin/payment-alerts/${ID}/refund`).send({})).status).toBe(401);
    expect(mockPaystackService.createRefund).not.toHaveBeenCalled();
  });
});

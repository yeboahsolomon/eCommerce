/** A seller's own settings, and what the public store page gives away. */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testSeller, testUser, getAuthCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import sellerRouter from '../routes/seller.routes.js';
import payoutRouter from '../routes/payout.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { emailService } from '../services/email.service.js';
import { emailSellersNewOrder } from '../services/seller-alerts.service.js';
import { isStoreClosed } from '../utils/product-visibility.js';
import { hashPassword } from '../utils/helpers.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/seller', sellerRouter);
app.use('/api/payouts', payoutRouter);
app.use(errorHandler);

const PASSWORD = 'Secret123!';
let hash: string;
const alertEmail = vi.spyOn(emailService, 'sendShopperUpdateEmail');
const store = {
  id: 's1', businessName: "Kwame's Palace", slug: 'kwames-palace', logoUrl: 'https://old.example/logo.png',
  mobileMoneyNumber: '0241234567', mobileMoneyProvider: 'MTN', mobileMoneyName: 'Kwame Asante',
  wallet: { currentBalance: 50_000 },
};
const account = { mobileMoneyProvider: 'TELECEL', mobileMoneyNumber: '0201234567', mobileMoneyName: 'Ama Asante' };

const put = (path: string, body: object, as: typeof testUser | typeof testSeller = testSeller) =>
  request(app).put(`/api/seller/${path}`).set('Cookie', getAuthCookie(as)).send(body);
const saved = () => mockPrisma.sellerProfile.update.mock.calls[0]?.[0].data;

beforeAll(async () => { hash = await hashPassword(PASSWORD); });
beforeEach(() => {
  resetAllMocks();
  alertEmail.mockReset().mockResolvedValue(undefined);
  mockPrisma.user.findUnique.mockResolvedValue(testSeller);
  mockPrisma.user.findUniqueOrThrow.mockResolvedValue({ ...testSeller, password: hash });
  mockPrisma.sellerProfile.findUnique.mockResolvedValue(store);
  mockPrisma.sellerProfile.findFirst.mockResolvedValue(null);
  mockPrisma.sellerProfile.update.mockImplementation(async ({ data }) => ({ ...store, ...data }));
});

describe('PUT /api/seller/me', () => {
  it('clears emptied boxes and shortens links to usernames', async () => {
    const res = await put('me', { description: '', instagram: 'https://www.instagram.com/my_shop/?hl=en', twitter: '@shop', facebook: '' });
    expect(res.status).toBe(200);
    expect(saved()).toEqual({ description: null, instagram: 'my_shop', twitter: 'shop', facebook: null });
  });

  it('ignores what a seller may not set here', async () => {
    await put('me', { emailLowStock: false, slug: 'x', commissionRate: 0, isVerified: true, isActive: true, mobileMoneyNumber: '0551234567' });
    expect(saved()).toEqual({ emailLowStock: false });
  });

  it('refuses unsafe links, pictures from elsewhere and a name in use', async () => {
    expect((await put('me', { website: 'javascript:alert(1)' })).status).toBe(400);
    expect((await put('me', { logoUrl: 'https://evil.example/x.png' })).status).toBe(400);
    mockPrisma.sellerProfile.findFirst.mockResolvedValue({ id: 'other' });
    expect((await put('me', { businessName: 'Taken Store' })).status).toBe(400);
    expect(saved()).toBeUndefined();
  });

  it('is for sellers', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(testUser);
    expect((await put('me', { description: 'x' }, testUser)).status).toBe(403);
  });
});

describe('PUT /api/seller/payout-account', () => {
  it('needs the right password', async () => {
    expect((await put('payout-account', account)).status).toBe(400);
    expect((await put('payout-account', { ...account, password: 'nope' })).status).toBe(400);
    expect(saved()).toBeUndefined();
  });

  it('saves the account without the password, and tells the owner', async () => {
    expect((await put('payout-account', { ...account, password: PASSWORD })).status).toBe(200);
    expect(saved()).toEqual(account);
    expect(alertEmail).toHaveBeenCalledWith(expect.objectContaining({ to: testSeller.email }));
  });
});

it('pays out only to the saved account, whatever the request says', async () => {
  mockPrisma.sellerProfile.findFirst.mockResolvedValue(store);
  mockPrisma.payout.findFirst.mockResolvedValue(null);
  mockPrisma.payout.create.mockResolvedValue({ id: 'p1', status: 'PENDING' });
  await request(app).post('/api/payouts/request').set('Cookie', getAuthCookie(testSeller)).send({ amount: 5000, ...account });
  expect(mockPrisma.payout.create.mock.calls[0][0].data).toMatchObject({ destinationNumber: '0241234567', destinationName: 'Kwame Asante' });
});

it('keeps private details out of the public store page', async () => {
  await request(app).get('/api/seller/kwames-palace');
  const { select, where } = mockPrisma.sellerProfile.findUnique.mock.calls[0][0];
  expect(where.isActive).toBe(true);
  for (const field of ['mobileMoneyNumber', 'idCardNumber', 'idCardImage', 'taxId', 'businessPhone', 'businessEmail', 'commissionRate', 'userId']) {
    expect(select).not.toHaveProperty(field);
  }
});

it('treats a paused store like a closed one', () => {
  expect(isStoreClosed({ isActive: true, isPaused: true })).toBe(true);
  expect(isStoreClosed({ isActive: true, isPaused: false })).toBe(false);
  expect(isStoreClosed(null)).toBe(false);
});

it('emails new orders only to sellers who want them', async () => {
  mockPrisma.order.findUnique.mockResolvedValue(null);
  await emailSellersNewOrder('o1');
  expect(mockPrisma.order.findUnique.mock.calls[0][0].include.sellerOrders.where).toEqual({ seller: { emailNewOrders: true } });
});

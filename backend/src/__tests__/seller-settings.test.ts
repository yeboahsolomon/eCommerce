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
import { paystackService } from '../services/paystack.service.js';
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
const nameCheck = vi.spyOn(paystackService, 'resolveMobileMoneyName');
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
  nameCheck.mockReset().mockResolvedValue(null); // can't be checked, as without Paystack keys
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

  it('saves the account without the password, starts the wait for payouts, and tells the owner', async () => {
    expect((await put('payout-account', { ...account, password: PASSWORD })).status).toBe(200);
    const { payoutAccountChangedAt, ...rest } = saved();
    expect(rest).toEqual({ ...account, mobileMoneyVerifiedName: null });
    expect(payoutAccountChangedAt).toBeInstanceOf(Date);
    expect(alertEmail).toHaveBeenCalledWith(expect.objectContaining({ to: testSeller.email, message: expect.stringMatching(/can be requested from/) }));
  });

  it('keeps the payout date when only the name is corrected', async () => {
    await put('payout-account', { mobileMoneyProvider: 'MTN', mobileMoneyNumber: '0241234567', mobileMoneyName: 'Kwame K. Asante', password: PASSWORD });
    expect(saved()).not.toHaveProperty('payoutAccountChangedAt');
  });

  it('checks the name with the network, only after the password', async () => {
    nameCheck.mockResolvedValue('AMA SERWAA ASANTE');
    await put('payout-account', { ...account, password: 'nope' });
    expect(nameCheck).not.toHaveBeenCalled();
    expect((await put('payout-account', { ...account, password: PASSWORD })).status).toBe(200);
    expect(nameCheck).toHaveBeenCalledWith('0201234567', 'TELECEL');
    expect(saved()).toMatchObject({ mobileMoneyVerifiedName: 'AMA SERWAA ASANTE' });
  });

  it("refuses a number registered to someone else, without saying who", async () => {
    nameCheck.mockResolvedValue('YAW BOATENG');
    const res = await put('payout-account', { ...account, password: PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/doesn't match the name this number is registered to/);
    expect(res.body.message).not.toMatch(/YAW|BOATENG/i);
    expect(saved()).toBeUndefined();
  });
});

describe('POST /api/payouts/request', () => {
  const ask = () => request(app).post('/api/payouts/request').set('Cookie', getAuthCookie(testSeller)).send({ amount: 5000, ...account });
  beforeEach(() => {
    mockPrisma.payout.findFirst.mockResolvedValue(null);
    mockPrisma.payout.create.mockResolvedValue({ id: 'p1', status: 'PENDING' });
  });

  it('pays out only to the saved account, whatever the request says', async () => {
    mockPrisma.sellerProfile.findFirst.mockResolvedValue(store);
    await ask();
    expect(mockPrisma.payout.create.mock.calls[0][0].data).toMatchObject({
      destinationNumber: '0241234567', destinationName: 'Kwame Asante', destinationVerified: false,
    });
  });

  it('marks the payout when the network confirmed the name', async () => {
    mockPrisma.sellerProfile.findFirst.mockResolvedValue({ ...store, mobileMoneyVerifiedName: 'KWAME ASANTE' });
    await ask();
    expect(mockPrisma.payout.create.mock.calls[0][0].data).toMatchObject({ destinationVerified: true });
  });

  it('waits a day after the payout account changes', async () => {
    mockPrisma.sellerProfile.findFirst.mockResolvedValue({ ...store, payoutAccountChangedAt: new Date(Date.now() - 3600_000) });
    const res = await ask();
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/changed recently/);
    expect(mockPrisma.payout.create).not.toHaveBeenCalled();

    mockPrisma.sellerProfile.findFirst.mockResolvedValue({ ...store, payoutAccountChangedAt: new Date(Date.now() - 25 * 3600_000) });
    expect((await ask()).status).toBe(200);
  });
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

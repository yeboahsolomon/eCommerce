/** Phone numbers are confirmed with a code sent over WhatsApp. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testUser, getAuthCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));
const { sendCode } = vi.hoisted(() => ({ sendCode: vi.fn() }));
vi.mock('../services/whatsapp.service.js', () => ({ sendWhatsAppCode: sendCode }));

import userRouter from '../routes/user.routes.js';
import authRouter from '../routes/auth.routes.js';
import { ApiError, errorHandler } from '../middleware/error.middleware.js';
import { localGhanaPhone } from '../utils/phone.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/user', userRouter);
app.use('/api/auth', authRouter);
app.use(errorHandler);

type Row = { id: string; userId: string; phone: string; codeHash: string; tries: number; expiresAt: Date; createdAt: Date };
let rows: Row[];

const post = (path: string, body: object) => request(app).post(`/api/user/phone/${path}`).set('Cookie', getAuthCookie(testUser)).send(body);
const send = (phone = '0241234567') => post('send-code', { phone });
const verify = (code: string, phone = '0241234567') => post('verify', { phone, code });
const sentCode = () => sendCode.mock.calls.at(-1)![1] as string;
const wrong = () => (sentCode() === '000000' ? '111111' : '000000');

beforeEach(() => {
  resetAllMocks();
  sendCode.mockReset().mockResolvedValue(undefined);
  rows = [];
  const { phoneCode } = mockPrisma;
  phoneCode.create.mockImplementation(async ({ data }) => {
    const row = { id: `c${rows.length}`, tries: 0, createdAt: new Date(), ...data };
    rows.push(row);
    return row;
  });
  phoneCode.findFirst.mockImplementation(async ({ where }) => rows.filter((r) => r.userId === where.userId && r.phone === where.phone).at(-1) ?? null);
  phoneCode.count.mockImplementation(async ({ where }) => rows.filter((r) => Object.entries(where).every(([k, v]) => r[k as keyof Row] === v)).length);
  phoneCode.deleteMany.mockImplementation(async ({ where }) => { if (where.id) rows = rows.filter((r) => r.id !== where.id); });
  phoneCode.updateMany.mockImplementation(async ({ where, data }) => {
    const hit = rows.filter((r) => (!where.id || r.id === where.id) && (!where.tries || r.tries < where.tries.lt));
    hit.forEach((r) => { if (data.tries) r.tries += 1; if (data.expiresAt) r.expiresAt = data.expiresAt; });
    return { count: hit.length };
  });
  mockPrisma.user.findUnique.mockResolvedValue(testUser);
  mockPrisma.user.update.mockResolvedValue(testUser);
  mockPrisma.$transaction.mockImplementation(async (steps: unknown) => Promise.all(steps as Promise<unknown>[]));
});

it('reads a Ghana number however it is typed, and nothing else', () => {
  for (const typed of ['0241234567', '+233 24 123 4567', '233241234567', '00233241234567', '024-123-4567']) {
    expect(localGhanaPhone(typed)).toBe('0241234567');
  }
  for (const typed of ['', '024123456', '0301234567', '+447700900123', 'hello']) expect(localGhanaPhone(typed)).toBeNull();
});

describe('Sending a code', () => {
  it('sends six digits and stores only a hash', async () => {
    const res = await send('+233241234567');
    expect(res.status).toBe(200);
    expect(sendCode).toHaveBeenCalledWith('0241234567', expect.stringMatching(/^\d{6}$/));
    expect(JSON.stringify(res.body)).not.toContain(sentCode());
    expect(JSON.stringify(rows)).not.toContain(sentCode());
  });

  it('sends nothing new within a minute', async () => {
    await send();
    const res = await send();
    expect(res.body.data).toMatchObject({ sent: false });
    expect(sendCode).toHaveBeenCalledTimes(1);
  });

  it('stops after ten in a day', async () => {
    for (let i = 0; i < 10; i++) await send(`02412345${i}0`);
    expect((await send()).status).toBe(429);
    expect(sendCode).toHaveBeenCalledTimes(10);
  });

  it('can be tried again at once when WhatsApp refused it', async () => {
    sendCode.mockRejectedValueOnce(new ApiError(502, 'no'));
    expect((await send()).status).toBe(502);
    expect((await send()).body.data.sent).toBe(true);
  });
});

describe('Checking a code', () => {
  it('saves the number as verified, once', async () => {
    await send();
    const code = sentCode();
    expect((await verify(code)).status).toBe(200);
    expect(mockPrisma.user.update).toHaveBeenCalledWith({ where: { id: testUser.id }, data: { phone: '0241234567', phoneVerified: true } });
    expect((await verify(code)).status).toBe(400);
  });

  it('refuses a wrong code, and even the right one after five tries', async () => {
    await send();
    for (let i = 0; i < 5; i++) expect((await verify(wrong())).status).toBe(400);
    expect((await verify(sentCode())).status).toBe(400);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses a code sent to another number, or an expired one', async () => {
    await send();
    expect((await verify(sentCode(), '0551234567')).status).toBe(400);
    rows[0].expiresAt = new Date(Date.now() - 1);
    expect((await verify(sentCode())).status).toBe(400);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });
});

describe('Changing the number on the profile', () => {
  const save = async (phone: string) => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...testUser, phone: '0241234567', phoneVerified: true });
    const res = await request(app).put('/api/auth/me').set('Cookie', getAuthCookie(testUser)).send({ phone });
    return { res, data: mockPrisma.user.update.mock.calls[0]?.[0].data };
  };

  it('takes the verified mark off a different number', async () => {
    expect((await save('0551234567')).data).toEqual({ phone: '0551234567', phoneVerified: false });
  });
  it('keeps it when the same number is typed differently', async () => {
    expect((await save('+233241234567')).data).toEqual({});
  });
  it('refuses something that is not a number', async () => {
    expect((await save('abc')).res.status).toBe(400);
  });
});

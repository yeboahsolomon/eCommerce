/**
 * Admin two-factor sign-in tests.
 * TOTP against the RFC 6238 vectors, then the whole sign-in flow through the
 * real admin router, with the SuperAdmin row kept in memory.
 */

import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { mockPrisma, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

import adminRouter from '../routes/admin/index.js';
import { errorHandler, notFoundHandler } from '../middleware/error.middleware.js';
import { base32Decode, base32Encode, generateTotp, hotp, verifyTotp } from '../utils/totp.js';
import { decryptSecret, encryptSecret } from '../services/admin-2fa.service.js';

// ==================== TOTP ====================

describe('TOTP (RFC 6238)', () => {
  const rfcSecret = Buffer.from('12345678901234567890'); // the RFC's SHA-1 test key

  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
  ])('matches the RFC test vector at T=%i', (seconds, expected) => {
    expect(hotp(rfcSecret, Math.floor(seconds / 30), 8)).toBe(expected);
  });

  it('round-trips base32', () => {
    const secret = base32Encode(rfcSecret);
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode(secret).equals(rfcSecret)).toBe(true);
  });

  it('accepts one step of clock drift either side, and no more', () => {
    const secret = base32Encode(rfcSecret);
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(secret, generateTotp(secret, now - 30_000), { nowMs: now })).toBe(step - 1);
    expect(verifyTotp(secret, generateTotp(secret, now + 30_000), { nowMs: now })).toBe(step + 1);
    expect(verifyTotp(secret, generateTotp(secret, now - 90_000), { nowMs: now })).toBeNull();
    expect(verifyTotp(secret, 'abcdef', { nowMs: now })).toBeNull();
  });

  it('encrypts secrets so they are not stored in the clear', () => {
    const stored = encryptSecret('JBSWY3DPEHPK3PXP');
    expect(stored).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(stored)).toBe('JBSWY3DPEHPK3PXP');
  });
});

// ==================== SIGN-IN FLOW ====================

const PASSWORD = 'correct horse battery';
let passwordHash: string;

type AdminRow = Record<string, unknown> & { id: string; email: string };
let row: AdminRow;

function applyData(data: Record<string, unknown>) {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && 'increment' in value) {
      row[key] = (row[key] as number) + (value as { increment: number }).increment;
    } else {
      row[key] = value;
    }
  }
}

function matches(where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Record<string, unknown>[]).some(matches);
    if (cond === null) return row[key] === null || row[key] === undefined;
    if (cond && typeof cond === 'object' && 'lt' in cond) {
      return typeof row[key] === 'number' && (row[key] as number) < (cond as { lt: number }).lt;
    }
    if (cond && typeof cond === 'object' && 'equals' in cond) {
      return JSON.stringify(row[key]) === JSON.stringify((cond as { equals: unknown }).equals);
    }
    return row[key] === cond;
  });
}

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/admin', adminRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

/** The value of one cookie the response set, or undefined. */
function setCookie(res: request.Response, name: string): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const found = raw?.find((c) => c.startsWith(`${name}=`));
  if (!found) return undefined;
  const value = found.split(';')[0].slice(name.length + 1);
  return value === '' ? undefined : value;
}

describe('Admin two-factor sign-in', () => {
  let app: express.Express;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash(PASSWORD, 4);
  });

  beforeEach(() => {
    resetAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));
    app = createApp();

    row = {
      id: 'cltest00000000superadmin',
      name: 'Test Super Admin',
      email: 'superadmin@test.com',
      passwordHash,
      phone: null,
      avatarUrl: null,
      isActive: true,
      lastLoginAt: null,
      lastLoginIP: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorPendingSecret: null,
      twoFactorLastStep: null,
      twoFactorEnabledAt: null,
      twoFactorRecoveryCodes: [],
      createdAt: new Date('2026-01-01'),
    };

    mockPrisma.superAdmin.findUnique.mockImplementation(async ({ where }: { where: { id?: string; email?: string } }) =>
      where.id === row.id || where.email === row.email ? { ...row } : null
    );
    mockPrisma.superAdmin.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      applyData(data);
      return { ...row };
    });
    mockPrisma.superAdmin.updateMany.mockImplementation(
      async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        if (!matches(where)) return { count: 0 };
        applyData(data);
        return { count: 1 };
      }
    );
    mockPrisma.securityLog.create.mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function passwordStep() {
    const res = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: row.email, password: PASSWORD });
    return { res, challenge: setCookie(res, 'admin_2fa') };
  }

  /** Enrol an authenticator; returns its secret and the recovery codes. */
  async function enrol() {
    const { challenge } = await passwordStep();
    const setup = await request(app).post('/api/admin/auth/2fa/setup').set('Cookie', `admin_2fa=${challenge}`);
    const secret = (setup.body.data.manualEntryKey as string).replace(/\s/g, '');
    const enable = await request(app)
      .post('/api/admin/auth/2fa/enable')
      .set('Cookie', `admin_2fa=${challenge}`)
      .send({ code: generateTotp(secret) });
    return { secret, enable, recoveryCodes: enable.body.data?.recoveryCodes as string[] };
  }

  it('a correct password alone does not start a session', async () => {
    const { res, challenge } = await passwordStep();

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, twoFactorRequired: true, setupRequired: true });
    expect(challenge).toBeDefined();
    expect(setCookie(res, 'admin_token')).toBeUndefined();

    // The challenge cookie is not a session.
    const me = await request(app).get('/api/admin/auth/me').set('Cookie', `admin_token=${challenge}`);
    expect(me.status).toBe(401);
  });

  it('refuses session tokens issued before two-factor sign-in existed', async () => {
    const legacy = jwt.sign(
      { adminId: row.id, email: row.email, role: 'superadmin' },
      process.env.ADMIN_JWT_SECRET || 'fallback_dev_admin_secret',
      { expiresIn: '8h' }
    );
    const me = await request(app).get('/api/admin/auth/me').set('Cookie', `admin_token=${legacy}`);
    expect(me.status).toBe(401);
  });

  it('still rejects a wrong password', async () => {
    const res = await request(app).post('/api/admin/auth/login').send({ email: row.email, password: 'nope' });
    expect(res.status).toBe(401);
    expect(setCookie(res, 'admin_2fa')).toBeUndefined();
  });

  it('enrols an authenticator, then opens a session and returns 10 recovery codes', async () => {
    const { challenge } = await passwordStep();
    const setup = await request(app).post('/api/admin/auth/2fa/setup').set('Cookie', `admin_2fa=${challenge}`);

    expect(setup.status).toBe(200);
    expect(setup.body.data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(row.twoFactorPendingSecret).toMatch(/^v1:/);
    const secret = (setup.body.data.manualEntryKey as string).replace(/\s/g, '');

    const wrong = await request(app)
      .post('/api/admin/auth/2fa/enable')
      .set('Cookie', `admin_2fa=${challenge}`)
      .send({ code: '000000' === generateTotp(secret) ? '111111' : '000000' });
    expect(wrong.status).toBe(401);
    expect(row.twoFactorEnabled).toBe(false);

    const enable = await request(app)
      .post('/api/admin/auth/2fa/enable')
      .set('Cookie', `admin_2fa=${challenge}`)
      .send({ code: generateTotp(secret) });

    expect(enable.status).toBe(200);
    expect(enable.body.data.recoveryCodes).toHaveLength(10);
    expect(row.twoFactorEnabled).toBe(true);
    expect(row.twoFactorPendingSecret).toBeNull();
    expect(row.failedLoginAttempts).toBe(0);

    const token = setCookie(enable, 'admin_token');
    expect(token).toBeDefined();
    const me = await request(app).get('/api/admin/auth/me').set('Cookie', `admin_token=${token}`);
    expect(me.status).toBe(200);
  });

  it('asks an enrolled admin for a code, and will not let a password replace the authenticator', async () => {
    await enrol();
    const { res, challenge } = await passwordStep();
    expect(res.body.setupRequired).toBe(false);

    const setup = await request(app).post('/api/admin/auth/2fa/setup').set('Cookie', `admin_2fa=${challenge}`);
    expect(setup.status).toBe(409);
  });

  it('accepts a fresh code once and refuses the same code again', async () => {
    const { secret } = await enrol();
    vi.setSystemTime(new Date('2026-12-14T10:01:00Z'));

    const first = await passwordStep();
    const code = generateTotp(secret);
    const ok = await request(app)
      .post('/api/admin/auth/2fa/verify')
      .set('Cookie', `admin_2fa=${first.challenge}`)
      .send({ code });
    expect(ok.status).toBe(200);
    expect(setCookie(ok, 'admin_token')).toBeDefined();

    const second = await passwordStep();
    const replay = await request(app)
      .post('/api/admin/auth/2fa/verify')
      .set('Cookie', `admin_2fa=${second.challenge}`)
      .send({ code });
    expect(replay.status).toBe(401);
    expect(setCookie(replay, 'admin_token')).toBeUndefined();
  });

  it('accepts each recovery code once', async () => {
    const { recoveryCodes } = await enrol();

    const first = await passwordStep();
    const ok = await request(app)
      .post('/api/admin/auth/2fa/verify')
      .set('Cookie', `admin_2fa=${first.challenge}`)
      .send({ recoveryCode: recoveryCodes[0].toUpperCase() });
    expect(ok.status).toBe(200);
    expect(ok.body.data.recoveryCodesRemaining).toBe(9);

    const second = await passwordStep();
    const again = await request(app)
      .post('/api/admin/auth/2fa/verify')
      .set('Cookie', `admin_2fa=${second.challenge}`)
      .send({ recoveryCode: recoveryCodes[0] });
    expect(again.status).toBe(401);
  });

  it('locks the account after five wrong codes', async () => {
    const { secret } = await enrol();
    const { challenge } = await passwordStep();
    const bad = generateTotp(secret) === '123456' ? '654321' : '123456';

    for (let i = 0; i < 4; i++) {
      const res = await request(app)
        .post('/api/admin/auth/2fa/verify')
        .set('Cookie', `admin_2fa=${challenge}`)
        .send({ code: bad });
      expect(res.status).toBe(401);
    }
    const fifth = await request(app)
      .post('/api/admin/auth/2fa/verify')
      .set('Cookie', `admin_2fa=${challenge}`)
      .send({ code: bad });
    expect(fifth.status).toBe(403);
    expect(row.lockedUntil).toBeInstanceOf(Date);

    // Even the right code is refused while locked.
    vi.setSystemTime(new Date('2026-12-14T10:01:00Z'));
    const locked = await request(app)
      .post('/api/admin/auth/2fa/verify')
      .set('Cookie', `admin_2fa=${challenge}`)
      .send({ code: generateTotp(secret) });
    expect(locked.status).toBe(403);
  });

  it('needs the challenge cookie for the second step', async () => {
    const res = await request(app).post('/api/admin/auth/2fa/verify').send({ code: '123456' });
    expect(res.status).toBe(401);
  });

  it('replaces recovery codes only with the password and a current code', async () => {
    const { secret, enable, recoveryCodes } = await enrol();
    const session = `admin_token=${setCookie(enable, 'admin_token')}`;
    vi.setSystemTime(new Date('2026-12-14T10:01:00Z'));

    const refused = await request(app)
      .post('/api/admin/auth/2fa/recovery-codes')
      .set('Cookie', session)
      .send({ password: 'wrong', code: generateTotp(secret) });
    expect(refused.status).toBe(401);

    const ok = await request(app)
      .post('/api/admin/auth/2fa/recovery-codes')
      .set('Cookie', session)
      .send({ password: PASSWORD, code: generateTotp(secret) });
    expect(ok.status).toBe(200);
    expect(ok.body.data.recoveryCodes).toHaveLength(10);
    expect(ok.body.data.recoveryCodes).not.toContain(recoveryCodes[0]);
  });

  it('moves to a new authenticator with the password and a current code', async () => {
    const { secret, enable, recoveryCodes } = await enrol();
    const session = `admin_token=${setCookie(enable, 'admin_token')}`;
    vi.setSystemTime(new Date('2026-12-14T10:01:00Z'));
    const start = (body: object) => request(app).post('/api/admin/auth/2fa/change').set('Cookie', session).send(body);
    const confirm = (code: string) =>
      request(app).post('/api/admin/auth/2fa/change/confirm').set('Cookie', session).send({ code });

    // A wrong password neither starts it nor uses up the recovery code.
    expect((await start({ password: 'wrong', recoveryCode: recoveryCodes[0] })).status).toBe(400);
    expect(row.twoFactorRecoveryCodes).toHaveLength(10);
    expect((await start({ password: PASSWORD })).status).toBe(400);
    expect((await confirm(generateTotp(secret))).status).toBe(400); // nothing was started

    const started = await start({ password: PASSWORD, code: generateTotp(secret) });
    expect(started.status).toBe(200);
    const newSecret = (started.body.data.manualEntryKey as string).replace(/\s/g, '');
    expect(newSecret).not.toBe(secret);

    // Until the new phone is confirmed the old one is still the one in use.
    expect(decryptSecret(row.twoFactorSecret as string)).toBe(secret);
    expect((await confirm(generateTotp(secret))).status).toBe(400);

    const done = await confirm(generateTotp(newSecret));
    expect(done.status).toBe(200);
    expect(done.body.data.recoveryCodes).toHaveLength(10);
    expect(decryptSecret(row.twoFactorSecret as string)).toBe(newSecret);
    expect(mockPrisma.adminSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: 'ACTIVE' }), data: { status: 'TERMINATED' } }),
    );
  });

  it('a recovery code also works when the old phone is gone, and is then used up', async () => {
    const { enable, recoveryCodes } = await enrol();
    const res = await request(app)
      .post('/api/admin/auth/2fa/change')
      .set('Cookie', `admin_token=${setCookie(enable, 'admin_token')}`)
      .send({ password: PASSWORD, recoveryCode: recoveryCodes[0] });
    expect(res.status).toBe(200);
    expect(row.twoFactorRecoveryCodes).toHaveLength(9);
  });
});

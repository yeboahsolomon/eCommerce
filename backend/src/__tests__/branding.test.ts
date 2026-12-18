/** The platform's name and tagline: the super admin changes them, and the site and emails use them. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { mockPrisma, testSuperAdmin, getAdminCookie, resetAllMocks } from './test-helpers.js';

vi.mock('../config/database.js', () => ({ default: mockPrisma, prisma: mockPrisma }));

import adminRouter from '../routes/admin/index.js';
import siteRoutes from '../routes/site.routes.js';
import { errorHandler } from '../middleware/error.middleware.js';
import { platformName, platformTagline, rememberBranding } from '../services/branding.service.js';
import { config } from '../config/env.js';

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/admin', adminRouter);
app.use('/api/site', siteRoutes);
app.use(errorHandler);

const save = (body: object, cookie = getAdminCookie()) =>
  request(app).put('/api/admin/settings/config').set('Cookie', cookie).send(body);

let stored: string | null;
let storedTagline: string | null;

beforeEach(() => {
  resetAllMocks();
  stored = 'Old Mall';
  storedTagline = 'Old tagline';
  rememberBranding({ platformName: null, platformTagline: null });
  mockPrisma.$transaction.mockImplementation(async (run: (tx: unknown) => unknown) => run(mockPrisma));
  mockPrisma.superAdmin.findUnique.mockResolvedValue({ ...testSuperAdmin, lockedUntil: null });
  mockPrisma.platformSettings.findUnique.mockImplementation(async () => ({ platformName: stored, platformTagline: storedTagline }));
  mockPrisma.platformSettings.upsert.mockImplementation(
    async ({ update }: { update: { platformName?: string | null; platformTagline?: string | null } }) => {
      if (update.platformName !== undefined) stored = update.platformName;
      if (update.platformTagline !== undefined) storedTagline = update.platformTagline;
      return { id: 'global', commissionRate: 5, platformName: stored, platformTagline: storedTagline };
    },
  );
  mockPrisma.sellerProfile.updateMany.mockResolvedValue({ count: 1 });
});

describe('GET /api/site', () => {
  it('gives the saved name, cacheable by browsers', async () => {
    const res = await request(app).get('/api/site');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ name: 'Old Mall', tagline: 'Old tagline' });
    expect(res.headers['cache-control']).toContain('public');
  });

  it('falls back to the APP_NAME and APP_TAGLINE settings when nothing was saved', async () => {
    stored = null;
    storedTagline = null;
    expect((await request(app).get('/api/site')).body.data).toEqual({ name: config.appName, tagline: config.appTagline });
  });
});

describe('PUT /api/admin/settings/config: platform name', () => {
  it('needs a signed-in super admin', async () => {
    const res = await request(app).put('/api/admin/settings/config').send({ platformName: 'New Mall' });
    expect(res.status).toBe(401);
    expect(mockPrisma.platformSettings.upsert).not.toHaveBeenCalled();
  });

  it('saves a tidied name, renames the official store and uses the name at once', async () => {
    const res = await save({ platformName: '  New   Mall ' });
    expect(res.status).toBe(200);
    expect(res.body.data.platformName).toBe('New Mall');
    expect(mockPrisma.sellerProfile.updateMany).toHaveBeenCalledWith({
      where: { slug: 'ghanamarket-official', businessName: 'Old Mall Official' },
      data: { businessName: 'New Mall Official', description: 'Official New Mall store' },
    });
    expect(platformName()).toBe('New Mall');
  });

  it('accepts names with & . \' and - inside', async () => {
    for (const name of ["Kofi's Market", 'Shop & Go', 'Afri-Mart', 'Mall 233', 'Accra.Shop']) {
      expect((await save({ platformName: name })).status).toBe(200);
    }
  });

  it('refuses names that are too short, too long or carry markup', async () => {
    for (const name of ['A', 'x'.repeat(41), '<b>Mall</b>', '-Mall', '   ', 'Ma\u0007ll']) {
      const res = await save({ platformName: name });
      expect(res.status, name).toBe(400);
    }
    expect(mockPrisma.platformSettings.upsert).not.toHaveBeenCalled();
  });

  it('goes back to the APP_NAME setting with null', async () => {
    const res = await save({ platformName: null });
    expect(res.status).toBe(200);
    expect(platformName()).toBe(config.appName);
    expect(mockPrisma.sellerProfile.updateMany.mock.calls[0][0].data.businessName).toBe(`${config.appName} Official`);
  });

  it('leaves the name and the store alone when only the commission changes', async () => {
    const res = await save({ commissionRate: 7 });
    expect(res.status).toBe(200);
    expect(mockPrisma.sellerProfile.updateMany).not.toHaveBeenCalled();
  });

  it('refuses an empty change', async () => {
    expect((await save({})).status).toBe(400);
  });
});

describe('PUT /api/admin/settings/config: tagline', () => {
  it('saves a tidied tagline, uses it at once and leaves the name and store alone', async () => {
    const res = await save({ platformTagline: '  Shop   Ghana, your way! ' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ platformTagline: 'Shop Ghana, your way!', platformName: 'Old Mall', defaultPlatformTagline: config.appTagline });
    expect(platformTagline()).toBe('Shop Ghana, your way!');
    expect(mockPrisma.sellerProfile.updateMany).not.toHaveBeenCalled();
  });

  it('saves the name and tagline together', async () => {
    const res = await save({ platformName: 'New Mall', platformTagline: 'Everything, delivered' });
    expect(res.status).toBe(200);
    expect(platformName()).toBe('New Mall');
    expect(platformTagline()).toBe('Everything, delivered');
  });

  it('refuses taglines that are too short, too long or carry markup', async () => {
    for (const tagline of ['A', 'x'.repeat(61), '<i>Shop</i>', '"Shop"', '   ']) {
      expect((await save({ platformTagline: tagline })).status, tagline).toBe(400);
    }
    expect(mockPrisma.platformSettings.upsert).not.toHaveBeenCalled();
  });

  it('goes back to the APP_TAGLINE setting with null', async () => {
    expect((await save({ platformTagline: null })).status).toBe(200);
    expect(platformTagline()).toBe(config.appTagline);
  });
});

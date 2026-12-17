/** The web server's requests are counted apart from visitors', and only with the right key. */

import { describe, it, expect } from 'vitest';
import { createHmac } from 'crypto';
import type { Request } from 'express';
import { config } from '../config/env.js';
import { isWebServer } from '../middleware/rate-limit.middleware.js';

const key = createHmac('sha256', config.adminJwtSecret!).update('web-server-requests').digest('hex');
const req = (header: string | undefined, method = 'GET') => ({ method, get: () => header }) as unknown as Request;

describe('Recognising the web server', () => {
  it('accepts the shared key', () => expect(isWebServer(req(key))).toBe(true));

  it.each([undefined, '', 'nonsense', key.slice(2), `${key}00`, key.replace(/^../, key.startsWith('00') ? '11' : '00')])(
    'refuses %s', (header) => expect(isWebServer(req(header))).toBe(false));

  it('only for reading', () => expect(isWebServer(req(key, 'POST'))).toBe(false));
});

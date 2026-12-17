/** The message sent to Meta's WhatsApp Cloud API. */

import { it, expect, vi, beforeAll, afterAll } from 'vitest';

const fetchMock = vi.fn();
let sendWhatsAppCode: (phone: string, code: string) => Promise<void>;

beforeAll(async () => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('WHATSAPP_ACCESS_TOKEN', 'token-1');
  vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '555');
  vi.resetModules();
  ({ sendWhatsAppCode } = await import('../services/whatsapp.service.js'));
});
afterAll(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('sends the code in the text and on the copy button', async () => {
  fetchMock.mockResolvedValue({ ok: true });
  await sendWhatsAppCode('0241234567', '012345');
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toMatch(/^https:\/\/graph\.facebook\.com\/v\d+\.\d+\/555\/messages$/);
  expect(options.headers.Authorization).toBe('Bearer token-1');
  const body = JSON.parse(options.body);
  expect(body.to).toBe('233241234567');
  const code = [{ type: 'text', text: '012345' }];
  expect(body.template.components).toEqual([
    { type: 'body', parameters: code },
    { type: 'button', sub_type: 'url', index: '0', parameters: code },
  ]);
});

it("doesn't show Meta's answer to the person", async () => {
  fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: { code: 190, message: 'Bad token' } }) });
  await expect(sendWhatsAppCode('0241234567', '012345')).rejects.toMatchObject({ statusCode: 502, message: expect.not.stringContaining('token') });
});

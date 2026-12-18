import crypto from 'crypto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { paystackService } from '../services/paystack.service.js';

describe('paystackService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('createRefund', () => {
    it('sends the refund to Paystack whenever a secret key is set (as checkout does)', async () => {
      const fetchMock = vi.fn().mockResolvedValue({ json: async () => ({ status: true }) });
      vi.stubGlobal('fetch', fetchMock);

      await expect(paystackService.createRefund('GHM-REF-1', 60000)).resolves.toBe(true);
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.paystack.co/refund',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ transaction: 'GHM-REF-1', amount: 60000 }),
        }),
      );
    });

    it('reports a refund Paystack rejects', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ status: false, message: 'nope' }) }));
      await expect(paystackService.createRefund('GHM-REF-1', 60000)).resolves.toBe(false);
    });
  });

  describe('momoNetworkFromPhone', () => {
    it.each([
      ['0241234567', 'MTN'],
      ['+233 55 111 2222', 'MTN'],
      ['233591112222', 'MTN'],
      ['0201234567', 'TELECEL'],
      ['0501234567', 'TELECEL'],
      ['0271234567', 'AIRTELTIGO'],
      ['0561234567', 'AIRTELTIGO'],
      ['0301234567', null], // landline
      ['024123', null],
      [null, null],
    ])('%s → %s', (phone, network) => {
      expect(paystackService.momoNetworkFromPhone(phone)).toBe(network);
    });
  });

  describe('verifyWebhookSignature', () => {
    const KEY = 'sk_test_signature_key';
    const body = '{"event":"charge.success","data":{"amount":3000000,"note":"café"}}';
    const sign = (payload: string, key = KEY) => crypto.createHmac('sha512', key).update(payload).digest('hex');
    const withKey = (key: string) => {
      const service = paystackService as unknown as { secretKey: string };
      const previous = service.secretKey;
      service.secretKey = key;
      return () => (service.secretKey = previous);
    };

    it('accepts the HMAC-SHA512 of the exact bytes received', () => {
      const restore = withKey(KEY);
      try {
        expect(paystackService.verifyWebhookSignature(Buffer.from(body), sign(body))).toBe(true);
      } finally {
        restore();
      }
    });

    it.each([
      ['a signature made with another key', () => sign(body, 'sk_test_other')],
      ['a signature of different bytes', () => sign(body.replace('café', 'cafe'))],
      ['a truncated signature', () => sign(body).slice(0, 64)],
      ['no signature', () => undefined],
    ])('rejects %s', (_name, signature) => {
      const restore = withKey(KEY);
      try {
        expect(paystackService.verifyWebhookSignature(Buffer.from(body), signature())).toBe(false);
      } finally {
        restore();
      }
    });
  });

  describe('momoNetworkFromName', () => {
    it.each([
      ['MTN', 'MTN'],
      ['mtn mobile money', 'MTN'],
      ['VOD', 'TELECEL'],
      ['Telecel', 'TELECEL'],
      ['ATL', 'AIRTELTIGO'],
      ['AirtelTigo', 'AIRTELTIGO'],
      ['', null],
      [null, null],
    ])('%s → %s', (name, network) => {
      expect(paystackService.momoNetworkFromName(name)).toBe(network);
    });
  });

  describe('the simulated checkout (no secret key, development)', () => {
    const withoutKey = () => {
      const service = paystackService as unknown as { secretKey: string };
      const previous = service.secretKey;
      service.secretKey = '';
      return () => (service.secretKey = previous);
    };
    const start = (reference: string) =>
      paystackService.initializeTransaction({
        email: 'buyer@test.com',
        amount: 125000,
        reference,
        channels: ['mobile_money'],
        callback_url: 'http://localhost:3000/payment/callback',
      });

    it('sends the customer to a page on the API, and reports nothing paid until they choose', async () => {
      const restore = withoutKey();
      try {
        const started = await start('GHM-SIM-1');
        expect(started.data.authorization_url).toMatch(/\/api\/payments\/sandbox\/GHM-SIM-1$/);
        expect((await paystackService.verifyTransaction('GHM-SIM-1')).data.status).toBe('abandoned');
      } finally {
        restore();
      }
    });

    it('pays the amount started, by the channel chosen, and sends the customer back', async () => {
      const restore = withoutKey();
      try {
        await start('GHM-SIM-2');
        expect(paystackService.sandboxDecide('GHM-SIM-2', 'pay')).toBe(
          'http://localhost:3000/payment/callback?reference=GHM-SIM-2&trxref=GHM-SIM-2',
        );
        const { data } = await paystackService.verifyTransaction('GHM-SIM-2');
        expect(data).toMatchObject({ status: 'success', amount: 125000, channel: 'mobile_money' });
        // A decision is final, like a real payment
        paystackService.sandboxDecide('GHM-SIM-2', 'decline');
        expect((await paystackService.verifyTransaction('GHM-SIM-2')).data.status).toBe('success');
      } finally {
        restore();
      }
    });

    it('declines when asked to', async () => {
      const restore = withoutKey();
      try {
        await start('GHM-SIM-3');
        paystackService.sandboxDecide('GHM-SIM-3', 'decline');
        expect((await paystackService.verifyTransaction('GHM-SIM-3')).data.status).toBe('failed');
      } finally {
        restore();
      }
    });

    it('is off when a key is set', () => {
      const service = paystackService as unknown as { secretKey: string };
      const previous = service.secretKey;
      service.secretKey = 'sk_test_x';
      try {
        expect(paystackService.sandboxDecide('GHM-SIM-1', 'pay')).toBeNull();
      } finally {
        service.secretKey = previous;
      }
    });
  });
});

describe('resolveMobileMoneyName', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks Paystack's account check with the network's code", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ json: async () => ({ status: true, data: { account_name: ' AMA ASANTE ' } }) });
    vi.stubGlobal('fetch', fetchMock);
    await expect(paystackService.resolveMobileMoneyName('0201234567', 'TELECEL')).resolves.toBe('AMA ASANTE');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.paystack.co/bank/resolve?account_number=0201234567&bank_code=VOD');
  });

  it.each([
    ['Paystack refuses', () => vi.fn().mockResolvedValue({ json: async () => ({ status: false, message: 'Could not resolve' }) })],
    ['no name is given', () => vi.fn().mockResolvedValue({ json: async () => ({ status: true, data: { account_name: null } }) })],
    ['Paystack is unreachable', () => vi.fn().mockRejectedValue(new Error('timeout'))],
  ])('gives null when %s', async (_case, make) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', make());
    await expect(paystackService.resolveMobileMoneyName('0241234567', 'MTN')).resolves.toBeNull();
  });
});

describe('isAllowedWebhookAddress', () => {
  it('accepts only the listed addresses, also when seen over IPv6', async () => {
    const { isAllowedWebhookAddress } = await import('../routes/webhook.routes.js');
    const paystack = ['52.31.139.75', '52.49.173.169', '52.214.14.220'];
    expect(isAllowedWebhookAddress('52.31.139.75', paystack)).toBe(true);
    expect(isAllowedWebhookAddress('::ffff:52.214.14.220', paystack)).toBe(true);
    expect(isAllowedWebhookAddress('41.66.1.2', paystack)).toBe(false);
    expect(isAllowedWebhookAddress('41.66.1.2', null)).toBe(true); // PAYSTACK_WEBHOOK_IPS=off
  });
});

describe('listTransactions', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for one page of the period, and gives the page count', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ json: async () => ({ status: true, data: [{ reference: 'R1' }], meta: { pageCount: 3 } }) });
    vi.stubGlobal('fetch', fetchMock);
    const page = await paystackService.listTransactions({
      from: new Date('2026-12-17T00:00:00Z'), to: new Date('2026-12-18T00:00:00Z'), status: 'success', page: 2,
    });
    expect(page).toEqual({ transactions: [{ reference: 'R1' }], pageCount: 3 });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '2026-12-17T00:00:00.000Z', to: '2026-12-18T00:00:00.000Z', page: '2', perPage: '100', status: 'success',
    });
  });

  it('throws when Paystack refuses, so a check never reads that as "no payments"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 500, json: async () => ({ status: false, message: 'down' }) }));
    await expect(
      paystackService.listTransactions({ from: new Date(), to: new Date(), page: 1 }),
    ).rejects.toThrow(/down/);
  });
});

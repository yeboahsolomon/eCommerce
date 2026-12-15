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
});

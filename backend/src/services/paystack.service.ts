import crypto from 'crypto';
import { config } from '../config/env.js';

// ==================== PAYSTACK SERVICE ====================
// Paystack payment gateway integration for Ghana

export interface PaystackInitializeRequest {
  email: string;
  amount: number; // In pesewas (kobo equivalent)
  reference: string;
  currency?: string;
  callback_url?: string;
  metadata?: {
    orderId: string;
    userId?: string;
    orderNumber?: string;
    custom_fields?: Array<{
      display_name: string;
      variable_name: string;
      value: string;
    }>;
  };
  channels?: ('card' | 'bank' | 'mobile_money' | 'qr' | 'ussd')[];
}

export interface PaystackInitializeResponse {
  status: boolean;
  message: string;
  data: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

/**
 * A transaction as Paystack describes it, in a verify answer and in charge.* webhooks.
 * status: success, failed, abandoned (checkout closed), or ongoing, pending,
 * processing, queued (e.g. a mobile money prompt not approved yet).
 */
export interface PaystackTransaction {
  id?: number;
  status: string;
  reference: string;
  /** In pesewas */
  amount: number;
  currency?: string;
  gateway_response?: string | null;
  paid_at?: string | null;
  channel?: string | null;
  metadata?: { orderId?: string; userId?: string; orderNumber?: string } | string | null;
  customer?: { email?: string | null; phone?: string | null } | null;
  authorization?: {
    card_type?: string | null;
    last4?: string | null;
    /** For mobile money, the network, e.g. "MTN" */
    bank?: string | null;
    brand?: string | null;
    channel?: string | null;
    mobile_money_number?: string | null;
  } | null;
}

export interface PaystackVerifyResponse {
  status: boolean;
  message: string;
  data: PaystackTransaction;
}

export interface PaystackWebhookEvent {
  event: string;
  data: {
    reference: string;
    status: string;
    amount: number;
    metadata: {
      orderId: string;
      userId: string;
    };
  };
}

export interface PaystackRefundResponse {
  status: boolean;
  message: string;
  data: any;
}

/** Paystack answered, and said no: nothing was sent. (A timeout is not this.) */
export class PaystackRejectedError extends Error {}

class PaystackService {
  private secretKey: string;
  private publicKey: string;
  private baseUrl: string;

  /**
   * Without a secret key (development only), payments are simulated: each one
   * started opens a small checkout page on the API (routes/payments.routes.ts)
   * where you choose to pay, decline or cancel, as on Paystack's page.
   */
  private sandbox = new Map<
    string,
    { amount: number; channel: string; callback: string; status: 'abandoned' | 'success' | 'failed' }
  >();

  /** Payments are simulated: no secret key, and not in production. */
  /** Real payments: a secret key is set */
  get isLive(): boolean {
    return !!this.secretKey;
  }

  get isSandbox(): boolean {
    return !this.secretKey && config.nodeEnv !== 'production';
  }

  sandboxPayment(reference: string) {
    return this.isSandbox ? this.sandbox.get(reference) : undefined;
  }

  /** The simulated checkout page's choice; returns where to send the customer back to. */
  sandboxDecide(reference: string, choice: 'pay' | 'decline' | 'cancel'): string | null {
    const payment = this.sandboxPayment(reference);
    if (!payment) return null;
    if (payment.status === 'abandoned' && choice !== 'cancel') payment.status = choice === 'pay' ? 'success' : 'failed';
    const back = new URL(payment.callback);
    back.searchParams.set('reference', reference);
    back.searchParams.set('trxref', reference);
    return back.toString();
  }

  constructor() {
    this.secretKey = config.paystack.secretKey;
    this.publicKey = config.paystack.publicKey;
    this.baseUrl = 'https://api.paystack.co';
  }

  // Generate unique transaction reference
  generateReference(prefix = 'GHM'): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `${prefix}-${timestamp}-${random}`;
  }

  // Initialize a payment transaction
  async initializeTransaction(
    request: PaystackInitializeRequest
  ): Promise<PaystackInitializeResponse> {
    // In development mode WITHOUT keys, simulate the response
    if (!this.secretKey) {
      if (config.nodeEnv === 'production') throw new Error('Payments are not set up: PAYSTACK_SECRET_KEY is missing');
      console.log('💳 [Paystack Sandbox] Initializing payment:', {
        reference: request.reference,
        amount: request.amount / 100, // Convert pesewas to cedis
      });
      this.sandbox.set(request.reference, {
        amount: request.amount,
        channel: request.channels?.[0] ?? 'card',
        callback: request.callback_url || `${config.frontendUrl}/payment/callback`,
        status: 'abandoned', // as Paystack reports a checkout nobody finished
      });
      const page = `${config.uploadsBaseUrl}/api/payments/sandbox/${encodeURIComponent(request.reference)}`;

      return {
        status: true,
        message: 'Authorization URL created',
        data: {
          authorization_url: page,
          access_code: `ACCESS_${Date.now()}`,
          reference: request.reference,
        },
      };
    }

    // Production: Make actual API call
    try {
      const response = await fetch(`${this.baseUrl}/transaction/initialize`, {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.secretKey}`,
        },
        body: JSON.stringify({
          email: request.email,
          amount: request.amount, // Paystack expects amount in smallest unit
          reference: request.reference,
          currency: request.currency || 'GHS',
          callback_url: request.callback_url,
          metadata: request.metadata,
          channels: request.channels || ['card', 'mobile_money'],
        }),
      });

      const data = await response.json();
      return data as PaystackInitializeResponse;
    } catch (error) {
      console.error('Paystack initialize error:', error);
      throw error;
    }
  }

  // Verify a transaction
  async verifyTransaction(reference: string): Promise<PaystackVerifyResponse> {
    // Without a key (development only): whatever was chosen on the simulated checkout page
    if (!this.secretKey) {
      if (config.nodeEnv === 'production') throw new Error('Payments are not set up: PAYSTACK_SECRET_KEY is missing');
      const started = this.sandbox.get(reference);
      console.log('💳 [Paystack Sandbox] Verifying payment:', reference);
      return {
        status: true,
        message: 'Verification successful',
        data: started && started.status !== 'abandoned'
          ? {
              status: started.status,
              reference,
              amount: started.amount,
              currency: 'GHS',
              gateway_response: started.status === 'success' ? 'Successful' : 'Declined by the customer (simulated)',
              paid_at: started.status === 'success' ? new Date().toISOString() : null,
              channel: started.channel,
              authorization:
                started.channel === 'card'
                  ? { card_type: 'visa', last4: '4081', channel: 'card' }
                  : { bank: 'MTN', channel: 'mobile_money', mobile_money_number: '0244000000' },
            }
          : { status: 'abandoned', reference, amount: 0, currency: 'GHS', gateway_response: 'The transaction was not completed' },
      };
    }

    // Production: Make actual API call
    try {
      const response = await fetch(
        `${this.baseUrl}/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(15000),
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
          },
        }
      );

      const data = await response.json();
      return data as PaystackVerifyResponse;
    } catch (error) {
      console.error('Paystack verify error:', error);
      throw error;
    }
  }

  /**
   * Whether a webhook really comes from Paystack: an HMAC-SHA512 of the exact
   * bytes received, keyed with the secret key. Pass the raw body, not
   * JSON.stringify of the parsed one: that can differ from what was signed.
   */
  verifyWebhookSignature(payload: string | Buffer, signature: string | undefined): boolean {
    if (!this.secretKey) {
      // Development without keys only: production never accepts an unsigned webhook
      if (config.nodeEnv === 'production') return false;
      console.warn('⚠️ PAYSTACK_SECRET_KEY not set: accepting the webhook unchecked (development only)');
      return true;
    }
    if (typeof signature !== 'string' || !/^[0-9a-f]{128}$/i.test(signature)) return false;
    const expected = crypto.createHmac('sha512', this.secretKey).update(payload).digest();
    return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  }

  // Get list of supported banks (for bank transfer)
  async getBanks(): Promise<{ name: string; code: string }[]> {
    if (!this.secretKey || config.nodeEnv !== 'production') {
      // Return sample Ghana banks
      return [
        { name: 'Access Bank', code: '044' },
        { name: 'Ecobank Ghana', code: '130' },
        { name: 'Fidelity Bank', code: '240' },
        { name: 'First Atlantic Bank', code: '080' },
        { name: 'GCB Bank', code: '040' },
        { name: 'Stanbic Bank', code: '190' },
        { name: 'Standard Chartered', code: '050' },
        { name: 'UBA Ghana', code: '060' },
        { name: 'Zenith Bank', code: '120' },
      ];
    }

    try {
      const response = await fetch(`${this.baseUrl}/bank?country=ghana`, {
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
        },
      });

      const data = await response.json() as { data: any[] };
      return data.data || [];
    } catch (error) {
      console.error('Paystack get banks error:', error);
      return [];
    }
  }

  // Create a refund. Like checkout, this goes to Paystack whenever a secret key
  // is set (a test key refunds test payments); it is only simulated without one.
  async createRefund(reference: string, amount?: number): Promise<boolean> {
    if (!this.secretKey) {
      if (config.nodeEnv === 'production') {
        console.error('Paystack refund refused: no secret key configured');
        return false;
      }
      console.log('💳 [Paystack Sandbox] Refund created for:', reference);
      return true;
    }

    try {
      const response = await fetch(`${this.baseUrl}/refund`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.secretKey}`,
        },
        body: JSON.stringify({
          transaction: reference,
          ...(amount && { amount }),
        }),
        signal: AbortSignal.timeout(15000),
      });

      const data = await response.json() as PaystackRefundResponse;
      return data.status === true;
    } catch (error) {
      console.error('Paystack refund error:', error);
      return false;
    }
  }

  /**
   * The mobile money network of a Ghana phone number (0XX…, 233XX…, +233XX…),
   * by prefix, as accepted by getMomoProviderCode; null if it isn't one.
   */
  /** The network Paystack names for a mobile money payment ("MTN", "VOD", "ATL", ...). */
  momoNetworkFromName(name: string | null | undefined): 'MTN' | 'TELECEL' | 'AIRTELTIGO' | null {
    const value = (name || '').toUpperCase();
    if (value.includes('MTN')) return 'MTN';
    if (value.includes('VOD') || value.includes('TELECEL') || value === 'VDF') return 'TELECEL';
    if (value.includes('AIRTEL') || value.includes('TIGO') || value === 'ATL') return 'AIRTELTIGO';
    return null;
  }

  momoNetworkFromPhone(phone: string | null | undefined): 'MTN' | 'TELECEL' | 'AIRTELTIGO' | null {
    const digits = (phone || '').replace(/\D/g, '');
    const local = digits.startsWith('233') ? `0${digits.slice(3)}` : digits;
    if (!/^0\d{9}$/.test(local)) return null;
    const prefix = local.slice(0, 3);
    if (['024', '025', '053', '054', '055', '059'].includes(prefix)) return 'MTN';
    if (['020', '050'].includes(prefix)) return 'TELECEL';
    if (['026', '027', '056', '057'].includes(prefix)) return 'AIRTELTIGO';
    return null;
  }

  // Get public key (for frontend)
  getPublicKey(): string {
    return this.publicKey;
  }

  // ==================== MOBILE MONEY PROVIDER CODES ====================

  /**
   * One page of transactions Paystack holds (GET /transaction), newest first.
   * Throws when Paystack can't be asked, so a check never mistakes "unreachable"
   * for "nothing there".
   */
  async listTransactions(query: { from: Date; to: Date; status?: 'success' | 'failed' | 'abandoned'; page: number; perPage?: number }) {
    if (!this.secretKey) throw new Error('Paystack transactions need a secret key');
    const params = new URLSearchParams({
      from: query.from.toISOString(),
      to: query.to.toISOString(),
      page: String(query.page),
      perPage: String(query.perPage ?? 100),
      ...(query.status && { status: query.status }),
    });
    const response = await fetch(`${this.baseUrl}/transaction?${params}`, {
      headers: { Authorization: `Bearer ${this.secretKey}` },
      signal: AbortSignal.timeout(20000),
    });
    const data = (await response.json()) as {
      status?: boolean;
      message?: string;
      data?: PaystackTransaction[];
      meta?: { pageCount?: number };
    };
    if (!data.status || !Array.isArray(data.data)) throw new Error(`Paystack transaction list failed: ${data.message ?? response.status}`);
    return { transactions: data.data, pageCount: data.meta?.pageCount ?? 1 };
  }

  /**
   * The name a mobile money number is registered to, from Paystack's account
   * check (GET /bank/resolve). null when it can't be checked: no key (simulated
   * payments), Paystack unreachable, or the network not supported. The check
   * is best effort, so callers treat null as "not confirmed", never as wrong.
   */
  async resolveMobileMoneyName(number: string, provider: string): Promise<string | null> {
    if (!this.secretKey) return null;
    try {
      const params = new URLSearchParams({ account_number: number, bank_code: this.getMomoProviderCode(provider) });
      const response = await fetch(`${this.baseUrl}/bank/resolve?${params}`, {
        headers: { Authorization: `Bearer ${this.secretKey}` },
        signal: AbortSignal.timeout(10000),
      });
      const data = (await response.json()) as { status?: boolean; data?: { account_name?: string | null } };
      const name = data.status ? data.data?.account_name?.trim() : '';
      return name || null;
    } catch (error) {
      console.error('Paystack account check failed:', error instanceof Error ? error.message : error);
      return null;
    }
  }

  /**
   * Paystack's code for a Ghana mobile money network, used as bank_code for
   * transfer recipients and account checks: MTN, VOD (Telecel, formerly
   * Vodafone) and ATL (AirtelTigo). Listed by GET /bank?currency=GHS&type=mobile_money.
   */
  getMomoProviderCode(provider: string): string {
    const network = this.momoNetworkFromName(provider) ?? 'MTN';
    return { MTN: 'MTN', TELECEL: 'VOD', AIRTELTIGO: 'ATL' }[network];
  }

  /**
   * Get display name for a provider code
   */
  getProviderDisplayName(provider: string): string {
    const names: Record<string, string> = {
      'MTN': 'MTN Mobile Money',
      'mtn': 'MTN Mobile Money',
      'TELECEL': 'Telecel Cash',
      'telecel': 'Telecel Cash',
      'vodafone': 'Telecel Cash',
      'AIRTELTIGO': 'AirtelTigo Money',
      'airteltigo': 'AirtelTigo Money',
    };
    return names[provider] || provider;
  }

  // ==================== PAYSTACK TRANSFERS (PAYOUTS) ====================

  /**
   * Create a transfer recipient (for seller payouts via MoMo)
   * Must be created before initiating a transfer
   */
  async createTransferRecipient(params: {
    name: string;
    accountNumber: string;   // MoMo phone number (e.g., 0241234567)
    bankCode: string;        // Paystack provider code (MPS, VDF, ATL)
    type?: string;           // 'mobile_money' or 'nuban'
    currency?: string;
  }): Promise<{ recipientCode: string; details: any }> {
    // Dev sandbox
    if (!this.secretKey || config.nodeEnv !== 'production') {
      const mockCode = `RCP_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      console.log('💳 [Paystack Sandbox] Created transfer recipient:', {
        name: params.name,
        number: params.accountNumber,
        bankCode: params.bankCode,
        recipientCode: mockCode,
      });
      return {
        recipientCode: mockCode,
        details: {
          type: params.type || 'mobile_money',
          name: params.name,
          account_number: params.accountNumber,
          bank_code: params.bankCode,
        },
      };
    }

    try {
      const response = await fetch(`${this.baseUrl}/transferrecipient`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.secretKey}`,
        },
        body: JSON.stringify({
          type: params.type || 'mobile_money',
          name: params.name,
          account_number: params.accountNumber,
          bank_code: params.bankCode,
          currency: params.currency || 'GHS',
        }),
      });

      const data = await response.json() as any;
      if (!data.status) {
        throw new Error(data.message || 'Failed to create transfer recipient');
      }

      return {
        recipientCode: data.data.recipient_code,
        details: data.data,
      };
    } catch (error) {
      console.error('Paystack create recipient error:', error);
      throw error;
    }
  }

  /**
   * Initiate a transfer (payout) to a recipient
   * @param amountInPesewas Amount in pesewas (smallest unit)
   */
  async initiateTransfer(params: {
    amountInPesewas: number;
    recipientCode: string;
    reason?: string;
    reference?: string;
  }): Promise<{ transferCode: string; reference: string; status: string }> {
    const reference = params.reference || this.generateReference('PAYOUT');

    // Dev sandbox
    if (!this.secretKey || config.nodeEnv !== 'production') {
      const mockCode = `TRF_${Date.now()}`;
      console.log('💳 [Paystack Sandbox] Transfer initiated:', {
        amount: params.amountInPesewas / 100,
        recipient: params.recipientCode,
        reference,
        transferCode: mockCode,
      });
      return {
        transferCode: mockCode,
        reference,
        status: 'pending',
      };
    }

    try {
      const response = await fetch(`${this.baseUrl}/transfer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.secretKey}`,
        },
        body: JSON.stringify({
          source: 'balance',
          amount: params.amountInPesewas,
          recipient: params.recipientCode,
          reason: params.reason || 'Seller payout',
          reference,
        }),
      });

      const data = await response.json() as any;
      if (!data.status) {
        const message = data.message || 'Failed to initiate transfer';
        // Only a 4xx is a clear "no"; after a 5xx the transfer may still exist.
        throw response.status < 500 ? new PaystackRejectedError(message) : new Error(message);
      }

      return {
        transferCode: data.data.transfer_code,
        reference: data.data.reference || reference,
        status: data.data.status,
      };
    } catch (error) {
      console.error('Paystack transfer error:', error);
      throw error;
    }
  }

  /**
   * Verify a transfer status
   */
  async verifyTransfer(reference: string): Promise<{
    status: string;
    amount: number;
    recipientCode: string;
    reason: string;
  }> {
    // Dev sandbox
    if (!this.secretKey || config.nodeEnv !== 'production') {
      console.log('💳 [Paystack Sandbox] Verifying transfer:', reference);
      return {
        status: 'success',
        amount: 5000,
        recipientCode: 'RCP_mock',
        reason: 'Seller payout',
      };
    }

    try {
      const response = await fetch(
        `${this.baseUrl}/transfer/verify/${encodeURIComponent(reference)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
          },
        }
      );

      const data = await response.json() as any;
      if (!data.status) {
        throw new Error(data.message || 'Transfer verification failed');
      }

      return {
        status: data.data.status,
        amount: data.data.amount,
        recipientCode: data.data.recipient?.recipient_code,
        reason: data.data.reason,
      };
    } catch (error) {
      console.error('Paystack verify transfer error:', error);
      throw error;
    }
  }
}

// Export singleton instance
export const paystackService = new PaystackService();

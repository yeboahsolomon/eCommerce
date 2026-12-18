import { Router, Request, Response } from 'express';
import { paystackService } from '../services/paystack.service.js';
import { paymentService } from '../services/payment.service.js';
import { config } from '../config/env.js';
import { clientIp } from '../utils/client-ip.js';

const router = Router();

/**
 * Paystack's webhook: payments (charge.success, charge.failed) and seller
 * payouts (transfer.success, transfer.failed, transfer.reversed).
 *
 * Set https://<api address>/webhook/paystack as the webhook URL in Paystack's
 * dashboard (Settings → API Keys & Webhooks). The signature is checked over the
 * exact bytes received (req.rawBody, kept by express.json in index.ts).
 *
 * In production, only Paystack's own addresses are accepted
 * (PAYSTACK_WEBHOOK_IPS). Behind a proxy or load balancer, set TRUST_PROXY so
 * the caller's real address is seen.
 *
 * Handling is idempotent, so an error answers 500 and Paystack sends the event
 * again later.
 */
export async function paystackWebhook(req: Request, res: Response) {
  if (config.nodeEnv === 'production' && !isAllowedWebhookAddress(clientIp(req), config.paystack.webhookIps)) {
    console.warn(`⚠️ Paystack webhook from ${clientIp(req)}, not a Paystack address: ignored`);
    res.status(403).json({ received: false });
    return;
  }

  const raw: Buffer | undefined = (req as Request & { rawBody?: Buffer }).rawBody;
  const signature = req.get('x-paystack-signature');
  if (!paystackService.verifyWebhookSignature(raw ?? JSON.stringify(req.body ?? {}), signature)) {
    console.warn('⚠️ Paystack webhook with a wrong signature: ignored');
    res.status(401).json({ received: false });
    return;
  }

  try {
    console.log(`📬 Paystack webhook: ${req.body?.event}`, { reference: req.body?.data?.reference });
    await paymentService.handlePaystackEvent(req.body);
    res.status(200).json({ received: true });
  } catch (error) {
    console.error('❌ Paystack webhook failed; Paystack will send it again:', error);
    res.status(500).json({ received: false });
  }
}

/** Whether a webhook may come from this address; null allows any. */
export function isAllowedWebhookAddress(ip: string, allowed: readonly string[] | null): boolean {
  if (allowed === null) return true;
  const address = ip.startsWith('::ffff:') ? ip.slice('::ffff:'.length) : ip; // IPv4 seen over IPv6
  return allowed.includes(address);
}

router.post('/paystack', paystackWebhook);

export default router;

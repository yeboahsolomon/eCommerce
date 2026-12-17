import { config } from '../config/env.js';
import { ApiError } from '../middleware/error.middleware.js';

const { accessToken, phoneNumberId, template, templateLanguage, apiVersion } = config.whatsapp;

/**
 * Sends verification codes through Meta's WhatsApp Cloud API. WhatsApp only
 * lets a business start a conversation with an approved template, so this
 * needs one of category "Authentication" with a copy-code button.
 *
 * Meta accepts numbers that aren't on WhatsApp and reports the failure later,
 * so a successful answer means "sent", not "delivered".
 */
export async function sendWhatsAppCode(phone: string, code: string): Promise<void> {
  if (!accessToken || !phoneNumberId) {
    if (config.nodeEnv === 'production') {
      console.error('[whatsapp] WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are not set, so no codes can be sent.');
      throw new ApiError(503, "Phone verification isn't available right now. Please try again later.");
    }
    console.log(`[whatsapp] Not set up, so nothing was sent. Code for ${phone}: ${code}`);
    return;
  }

  const text = [{ type: 'text', text: code }];
  let failure: unknown;
  try {
    const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: `233${phone.slice(1)}`,
        type: 'template',
        template: {
          name: template,
          language: { code: templateLanguage },
          components: [
            { type: 'body', parameters: text },
            // The copy-code button; Meta turns it into a "url" button when the template is made.
            { type: 'button', sub_type: 'url', index: '0', parameters: text },
          ],
        },
      }),
    });
    if (response.ok) return;
    const body = (await response.json().catch(() => null)) as { error?: { code?: number; message?: string } } | null;
    failure = `${response.status} ${body?.error?.code ?? ''} ${body?.error?.message ?? ''}`;
  } catch (error) {
    failure = error instanceof Error ? error.message : error;
  }
  console.error('[whatsapp] Code not sent:', failure);
  throw new ApiError(502, "We couldn't send the WhatsApp code. Check the number and try again.");
}

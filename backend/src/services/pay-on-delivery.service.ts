/**
 * Pay on delivery: the super admin can turn it off, or keep it for orders up
 * to a set total (Settings > Pay on delivery). Checkout shows the rules
 * (GET /api/payments/methods); placing an order enforces them.
 */
import prisma from '../config/database.js';

export interface PayOnDeliveryRules {
  enabled: boolean;
  /** The largest order total it may be used for; null: any */
  maxOrderInPesewas: number | null;
}

export async function getPayOnDeliveryRules(): Promise<PayOnDeliveryRules> {
  const settings = await prisma.platformSettings.findUnique({
    where: { id: 'global' },
    select: { payOnDeliveryEnabled: true, payOnDeliveryMaxInPesewas: true },
  });
  return {
    enabled: settings?.payOnDeliveryEnabled ?? true,
    maxOrderInPesewas: settings?.payOnDeliveryMaxInPesewas ?? null,
  };
}

/** Why an order of this total can't be paid on delivery; null if it can. */
export function payOnDeliveryRefusal(rules: PayOnDeliveryRules, totalInPesewas: number): string | null {
  if (!rules.enabled) return "Pay on delivery isn't available right now. Pay with mobile money or card.";
  if (rules.maxOrderInPesewas !== null && totalInPesewas > rules.maxOrderInPesewas) {
    const limit = (rules.maxOrderInPesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `Pay on delivery is for orders up to ₵${limit}. Pay with mobile money or card.`;
  }
  return null;
}

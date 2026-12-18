/** How payment methods and statuses are named to customers. */

const METHOD_LABELS: Record<string, string> = {
  MOMO_MTN: 'MTN Mobile Money',
  MOMO_VODAFONE: 'Telecel Cash',
  MOMO_AIRTELTIGO: 'AirtelTigo Money',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank transfer',
  CASH_ON_DELIVERY: 'Pay on delivery',
};

export const paymentMethodLabel = (method: string | null | undefined) =>
  (method && METHOD_LABELS[method]) || (method ? method.replace(/_/g, ' ').toLowerCase() : 'Not chosen');

export const isPayOnDelivery = (method: string | null | undefined) => method === 'CASH_ON_DELIVERY';

/** The payment's state, as a customer would put it. */
export function paymentStatusLabel(payment: { method: string; status: string } | null | undefined) {
  if (!payment) return 'Not paid';
  if (isPayOnDelivery(payment.method)) {
    return payment.status === 'SUCCESS' ? 'Paid on delivery' : 'Pay when it arrives';
  }
  switch (payment.status) {
    case 'SUCCESS':
      return 'Paid';
    case 'PROCESSING':
      return 'Waiting for payment';
    case 'FAILED':
      return 'Payment declined';
    case 'REFUNDED':
      return 'Refunded';
    case 'PARTIALLY_REFUNDED':
      return 'Partly refunded';
    case 'CANCELLED':
      return 'Not paid';
    default:
      return 'Not paid yet';
  }
}

/** How long an order waits for its online payment (the API's PAYMENT_WINDOW_MINUTES). */
export const PAYMENT_WINDOW_MINUTES = 60;

/** Hours payouts wait after a seller's payout account changes (the server enforces it). */
export const PAYOUT_ACCOUNT_HOLD_HOURS = 24;

/** When payouts to a changed account may be requested; null when they already may. */
export function payoutsAllowedFrom(changedAt: string | null | undefined, now = Date.now()): Date | null {
  if (!changedAt) return null;
  const from = new Date(new Date(changedAt).getTime() + PAYOUT_ACCOUNT_HOLD_HOURS * 3600_000);
  return from.getTime() > now ? from : null;
}

export const formatWhen = (date: Date) =>
  date.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

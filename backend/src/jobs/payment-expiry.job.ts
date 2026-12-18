import cron from 'node-cron';
import { paymentService, PAYMENT_WINDOW_MINUTES } from '../services/payment.service.js';

let running = false;

/**
 * Every 5 minutes: orders paid online that weren't paid within
 * PAYMENT_WINDOW_MINUTES are cancelled, so their items go back on sale.
 * Each is checked with Paystack first (see expireUnpaidOrders).
 */
export const startPaymentExpiryJob = () => {
  cron.schedule('*/5 * * * *', async () => {
    if (running) return;
    running = true;
    try {
      const closed = await paymentService.expireUnpaidOrders();
      if (closed) console.log(`[Cron] Closed ${closed} unpaid order(s) after ${PAYMENT_WINDOW_MINUTES} minutes.`);
    } catch (error) {
      console.error('[Cron Error] Closing unpaid orders failed:', error);
    } finally {
      running = false;
    }
  });
  console.log('[Jobs] Unpaid order expiry cron job scheduled.');
};

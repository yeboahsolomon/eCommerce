import cron from 'node-cron';
import { reconcileWithPaystack } from '../services/payment-reconciliation.service.js';

let running = false;

/**
 * Every day at 02:30 (Ghana time): yesterday's payments are checked against
 * Paystack's records (see payment-reconciliation.service.ts). Problems show
 * up under Payment alerts in the admin dashboard.
 */
export const startPaymentReconciliationJob = () => {
  cron.schedule(
    '30 2 * * *',
    async () => {
      if (running) return;
      running = true;
      try {
        const report = await reconcileWithPaystack();
        if (!report.skipped) {
          console.log(
            `[Cron] Checked ${report.checked} Paystack payment(s) from ${report.from.slice(0, 10)}: ` +
              `${report.settledNow} settled now, ${report.missingAtPaystack} not paid at Paystack.`,
          );
        }
      } catch (error) {
        console.error('[Cron Error] Checking payments against Paystack failed:', error);
      } finally {
        running = false;
      }
    },
    { timezone: 'Africa/Accra' },
  );
  console.log('[Jobs] Daily Paystack payment check scheduled.');
};

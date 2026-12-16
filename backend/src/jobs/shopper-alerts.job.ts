import cron from 'node-cron';
import { sendBackInStockAlerts, sendPriceDropAlerts } from '../services/shopper-alerts.service.js';

let running = false;

/**
 * Back-in-stock and price-drop notices, every 10 minutes. Checking on a timer
 * (rather than on each edit) covers every way stock and prices change: seller
 * edits, admin edits, cancelled orders and returns.
 */
export const startShopperAlertsJob = () => {
  cron.schedule('*/10 * * * *', async () => {
    if (running) return;
    running = true;
    try {
      const inStock = await sendBackInStockAlerts();
      const drops = await sendPriceDropAlerts();
      if (inStock || drops) console.log(`[Cron] Shopper alerts sent: ${inStock} back in stock, ${drops} price drops.`);
    } catch (error) {
      console.error('[Cron Error] Shopper alerts failed:', error);
    } finally {
      running = false;
    }
  });
  console.log('[Jobs] Shopper alerts cron job scheduled.');
};

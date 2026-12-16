/**
 * Loads prisma/sample-data.json into the database, the first time only.
 * Part of `npm run db:deploy`, so it runs on every deploy and does nothing
 * after the first.
 *
 *   npm run sample-data:load             # once per database
 *   npm run sample-data:load -- --force  # add the missing sample rows again
 *
 * Set SAMPLE_SELLER_PASSWORD for the first load to be able to sign in to the
 * sample stores as <store-slug>@sample.invalid.
 */
import { readFileSync } from 'node:fs';
import { prisma } from '../config/database.js';
import { loadSampleData, type SampleData } from '../services/sample-data.service.js';

async function main() {
  const data = JSON.parse(readFileSync('prisma/sample-data.json', 'utf8')) as SampleData;
  const result = await loadSampleData(data, {
    force: process.argv.includes('--force'),
    sellerPassword: process.env.SAMPLE_SELLER_PASSWORD,
  });
  console.log(
    result.loaded
      ? `✅ Sample data loaded: ${result.products} products, ${result.stores} stores, ${result.categories} categories, ${result.coupons} coupons.`
      : '✅ Sample data was loaded before, so nothing was changed.',
  );
}

main()
  .then(() => 0, (error) => {
    console.error('❌ Could not load the sample data:', error);
    return 1;
  })
  .then(async (code) => {
    await prisma.$disconnect();
    process.exit(code); // an open Redis connection would keep the process alive
  });

/**
 * Saves the sample data of your development database to prisma/sample-data.json,
 * which deploys load into a new database.
 *
 *   npm run sample-data:save              # rows already marked as sample data
 *   npm run sample-data:save -- --mark-all # first mark everything in the catalogue
 */
import { writeFileSync } from 'node:fs';
import { config } from '../config/env.js';
import { prisma } from '../config/database.js';
import { markAllAsSample, readSampleData } from '../services/sample-data.service.js';

async function main() {
  if (process.argv.includes('--mark-all')) {
    // On the live site this would mark real sellers' products for removal.
    const { hostname } = new URL(config.databaseUrl);
    if (config.nodeEnv === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
      throw new Error('--mark-all only works on a database on this computer.');
    }
    await markAllAsSample();
  }
  const data = await readSampleData();
  if (data.products.length === 0) throw new Error('There is no sample data in this database. Nothing was saved.');
  writeFileSync('prisma/sample-data.json', `${JSON.stringify(data, null, 2)}\n`);
  console.log('✅ Saved prisma/sample-data.json:', Object.entries(data).map(([name, rows]) => `${rows.length} ${name}`).join(', '));
}

main()
  .then(() => 0, (error) => {
    console.error('❌', error instanceof Error ? error.message : error);
    return 1;
  })
  .then(async (code) => {
    await prisma.$disconnect();
    process.exit(code);
  });

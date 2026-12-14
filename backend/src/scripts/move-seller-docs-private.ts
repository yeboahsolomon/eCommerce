/**
 * One-off migration: move seller identity documents (Ghana Card front/back,
 * business registration) that older applications stored in the PUBLIC R2
 * bucket into private storage (private/seller-docs), served only to a
 * signed-in super admin via GET /api/admin/seller-docs/:filename.
 *
 * For each document URL on the public bucket:
 *   1. download it from R2 (with the API credentials, not the public URL)
 *   2. save it as private/seller-docs/<uuid>.<ext>
 *   3. point the application at the private URL
 *   4. only then delete the public R2 object
 *
 * Safe to run again: documents already private are skipped.
 *
 *   npx tsx src/scripts/move-seller-docs-private.ts --dry-run
 *   npx tsx src/scripts/move-seller-docs-private.ts
 */
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { S3Client, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { PrismaClient } from '@prisma/client';
import { config } from '../config/env.js';
import { getSellerDocUrl } from '../middleware/multer.middleware.js';

const DOC_FIELDS = ['ghanaCardImageUrl', 'ghanaCardBackImageUrl', 'businessRegImageUrl'] as const;
type DocField = (typeof DOC_FIELDS)[number];

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.pdf']);
const dryRun = process.argv.includes('--dry-run');

const prisma = new PrismaClient();
const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${config.r2.accountId}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: config.r2.accessKeyId || '',
    secretAccessKey: config.r2.secretAccessKey || '',
  },
});

const publicBase = (config.r2.publicUrl || '').replace(/\/+$/, '');
const docsDir = path.join(process.cwd(), 'private', 'seller-docs');

/** R2 key of a public-bucket URL, or null if the URL is not on the public bucket. */
function publicKey(url: string | null): string | null {
  if (!url || !publicBase || !url.startsWith(`${publicBase}/`)) return null;
  return decodeURIComponent(url.slice(publicBase.length + 1).split('?')[0]);
}

async function download(key: string): Promise<Buffer> {
  const res = await s3.send(new GetObjectCommand({ Bucket: config.r2.bucketName, Key: key }));
  const bytes = await res.Body!.transformToByteArray();
  return Buffer.from(bytes);
}

async function main() {
  if (!publicBase || !config.r2.bucketName) {
    throw new Error('R2_PUBLIC_URL and R2_BUCKET_NAME must be set.');
  }
  fs.mkdirSync(docsDir, { recursive: true });

  const apps = await prisma.sellerApplication.findMany({
    select: { id: true, ghanaCardImageUrl: true, ghanaCardBackImageUrl: true, businessRegImageUrl: true },
  });

  let moved = 0;
  let failed = 0;

  for (const app of apps) {
    const update: Partial<Record<DocField, string>> = {};
    const toDelete: string[] = [];

    for (const field of DOC_FIELDS) {
      const key = publicKey(app[field]);
      if (!key) continue;

      const ext = path.extname(key).toLowerCase();
      if (!ALLOWED_EXT.has(ext)) {
        console.warn(`  ! ${app.id} ${field}: unexpected file type "${ext}", skipped`);
        failed++;
        continue;
      }

      if (dryRun) {
        console.log(`  would move ${app.id} ${field}: ${key}`);
        moved++;
        continue;
      }

      try {
        const data = await download(key);
        const filename = `${randomUUID()}${ext}`;
        fs.writeFileSync(path.join(docsDir, filename), data, { mode: 0o600 });
        update[field] = getSellerDocUrl(filename, config.uploadsBaseUrl);
        toDelete.push(key);
        console.log(`  moved ${app.id} ${field} -> ${filename} (${data.length} bytes)`);
      } catch (err) {
        failed++;
        console.error(`  ! ${app.id} ${field}: ${(err as Error).message}`);
      }
    }

    if (dryRun || Object.keys(update).length === 0) continue;

    // Point the application at the private copies first; only then remove the public ones.
    await prisma.sellerApplication.update({ where: { id: app.id }, data: update });
    for (const key of toDelete) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: config.r2.bucketName, Key: key }));
        moved++;
      } catch (err) {
        failed++;
        console.error(`  ! could not delete public copy ${key}: ${(err as Error).message}`);
      }
    }
  }

  console.log(`\n${dryRun ? 'Dry run: ' : ''}${moved} document(s) ${dryRun ? 'to move' : 'moved'}, ${failed} problem(s).`);
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

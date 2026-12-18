
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { config } from '../config/env.js'; // Assuming config is exported from here

/** Uploaded files never change in place: a new picture gets a new key */
export const IMMUTABLE = 'public, max-age=31536000, immutable';

export class R2Service {
  private s3Client: S3Client;
  private bucketName: string;
  private publicUrl: string;

  constructor() {
    this.bucketName = config.r2.bucketName;
    this.publicUrl = config.r2.publicUrl;

    const accountId = config.r2.accountId;
    const accessKeyId = config.r2.accessKeyId;
    const secretAccessKey = config.r2.secretAccessKey;

    if (!accountId || !accessKeyId || !secretAccessKey || !this.bucketName) {
      console.warn('R2 credentials missing. Image uploads will fail.');
    }

    this.s3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: accessKeyId || '',
        secretAccessKey: secretAccessKey || '',
      },
      forcePathStyle: false, // R2 supports virtual-hosted style but path style often safer for custom endpoints? Actually R2 suggests path style is fine or virtual. We use endpoint so path style might be needed or not.
      // Actually standard S3 SDK with R2 endpoint works fine.
    });
  }

  /**
   * Delete a file from R2
   * @param key The key of the file to delete
   */
  async deleteFile(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    await this.s3Client.send(command);
  }

  /**
   * Store an uploaded picture as a WebP no larger than maxSize on its longest side,
   * turned upright first: phone cameras record the turn in EXIF instead of the pixels.
   * Every key is new (a UUID), so browsers and CDNs may keep the file for a year.
   */
  async uploadProcessedImage(fileBuffer: Buffer, key: string, maxSize: number): Promise<string> {
    const processedBuffer = await sharp(fileBuffer)
      .rotate()
      .resize(maxSize, maxSize, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 5 })
      .toBuffer();

    await this.s3Client.send(new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Body: processedBuffer,
      ContentType: 'image/webp',
      CacheControl: IMMUTABLE,
    }));

    return this.getPublicUrl(key);
  }

  getPublicUrl(key: string): string {
    if (this.publicUrl) {
        // Ensure no double slashes if publicUrl has trailing slash
        const baseUrl = this.publicUrl.replace(/\/$/, '');
        const cleanKey = key.replace(/^\//, '');
        return `${baseUrl}/${cleanKey}`;
    }
    // Fallback? or return null?
    return '';
  }
}

export const r2Service = new R2Service();

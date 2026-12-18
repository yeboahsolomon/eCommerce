import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { IMMUTABLE, R2Service } from '../services/r2.service.js';

describe('uploaded pictures', () => {
  it('are turned upright, shrunk to the limit, stored as WebP and cached for a year', async () => {
    const service = new R2Service();
    const send = vi.fn().mockResolvedValue({});
    (service as unknown as { s3Client: { send: typeof send } }).s3Client = { send };

    // A phone photo: pixels stored sideways (3:1), EXIF says "turn 90°"
    const photo = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: '#c33' } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    await service.uploadProcessedImage(photo, 'products/s1/a.webp', 1600);

    const input = send.mock.calls[0][0].input;
    expect(input).toMatchObject({ Key: 'products/s1/a.webp', ContentType: 'image/webp', CacheControl: IMMUTABLE });
    const stored = await sharp(input.Body).metadata();
    expect(stored.format).toBe('webp');
    expect([stored.width, stored.height]).toEqual([533, 1600]);
  });

  it('never enlarges a small picture', async () => {
    const service = new R2Service();
    const send = vi.fn().mockResolvedValue({});
    (service as unknown as { s3Client: { send: typeof send } }).s3Client = { send };
    const small = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#fff' } }).png().toBuffer();

    await service.uploadProcessedImage(small, 'avatars/u/a.webp', 512);
    const stored = await sharp(send.mock.calls[0][0].input.Body).metadata();
    expect([stored.width, stored.height]).toEqual([200, 100]);
  });
});

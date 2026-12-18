import type { ImageLoaderProps } from "next/image";

/**
 * Unsplash resizes and re-encodes on its own CDN, so its pictures are asked for at the
 * exact width the screen needs instead of passing through our image optimiser.
 */
export function unsplashLoader({ src, width, quality }: ImageLoaderProps): string {
  const url = new URL(src);
  url.searchParams.set("auto", "format");
  url.searchParams.set("fit", "crop");
  url.searchParams.set("w", String(width));
  url.searchParams.set("q", String(quality ?? 70));
  return url.toString();
}

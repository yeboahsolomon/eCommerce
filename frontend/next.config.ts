import path from 'node:path';

/**
 * Where pictures can come from: our storage (R2), the API, and the sample data's hosts.
 * IMAGE_HOSTS adds more, comma separated, e.g. a custom domain put in front of R2.
 */
function imageHosts() {
  const hosts: { protocol: 'http' | 'https'; hostname: string; port?: string; pathname: string }[] = [
    { protocol: 'https', hostname: 'pub-4fec403f8065446fb49800a3ad118b14.r2.dev', pathname: '/**' },
    { protocol: 'https', hostname: 'images.unsplash.com', pathname: '/**' },
    { protocol: 'https', hostname: 'placehold.co', pathname: '/**' },
  ];
  const urls = [process.env.NEXT_PUBLIC_API_URL, ...(process.env.IMAGE_HOSTS ?? '').split(',')];
  for (const raw of urls) {
    const value = raw?.trim();
    if (!value) continue;
    try {
      const url = new URL(value.includes('://') ? value : `https://${value}`);
      hosts.push({ protocol: url.protocol === 'http:' ? 'http' : 'https', hostname: url.hostname, port: url.port, pathname: '/**' });
    } catch {
      console.warn(`IMAGE_HOSTS: "${value}" is not a host name`);
    }
  }
  return hosts;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Pin the workspace root: a stray package-lock.json in the user folder
  // otherwise makes Turbopack guess the wrong root (and warn on every start).
  turbopack: {
    root: path.join(__dirname),
  },
  // The admin panel must never load inside another site's frame (clickjacking),
  // and its addresses aren't passed on to other sites.
  async headers() {
    return [
      {
        source: '/admin/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ];
  },
  // Browsers and search engines also ask for this address by themselves
  async rewrites() {
    return [{ source: '/favicon.ico', destination: '/app-icon/tab' }];
  },
  // Legacy seller product routes → canonical dashboard routes
  async redirects() {
    return [
      { source: '/seller/products', destination: '/seller/dashboard/products', permanent: true },
      { source: '/seller/products/add', destination: '/seller/dashboard/products/new', permanent: true },
      { source: '/seller/products/:id/edit', destination: '/seller/dashboard/products/:id/edit', permanent: true },
      // /shop/<seller-slug> is a store page; the bare /shop index has no page of its own
      { source: '/shop', destination: '/products', permanent: false },
    ];
  },
  images: {
    // AVIF where the browser takes it (about half the size of JPEG), WebP otherwise
    formats: ['image/avif', 'image/webp'],
    // Widths copies are made at. Few on purpose: every width is listed for every picture in
    // the page's HTML, and the next one up is never far off.
    deviceSizes: [640, 828, 1200, 1600, 2400],
    imageSizes: [96, 256, 384],
    qualities: [60, 75],
    // Uploads never change in place (each has a new name), so copies can be kept a month
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Only these hosts: the optimiser must not fetch and resize pictures from anywhere on the web
    remotePatterns: imageHosts(),
  },
};

export default nextConfig;

import path from 'node:path';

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
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        pathname: '**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '**',
      },
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '3001',
        pathname: '**',
      },
      {
        protocol: 'https',
        hostname: 'pub-4fec403f8065446fb49800a3ad118b14.r2.dev',
        pathname: '**',
      },
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;

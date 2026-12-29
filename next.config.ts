import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Camera, microphone, screen and place only for our own pages (classes, vivas, address); the rest for nobody.
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(self), geolocation=(self), payment=(), usb=(), serial=(), bluetooth=(), midi=()' },
  // Ask Chrome/Edge for the exact phone model and Windows version on the next request (the sign-in POST).
  { key: 'Accept-CH', value: 'Sec-CH-UA-Model, Sec-CH-UA-Platform-Version' },
];

// One id per build. Set once on process.env so every build worker inlines the same value.
// Open pages compare it with /api/version and refresh themselves after a new deploy.
process.env.APP_BUILD ||= Date.now().toString(36);

const nextConfig: NextConfig = {
  env: { APP_BUILD: process.env.APP_BUILD },
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  // BUILD_CPUS=2 lets a low-memory computer build (each worker opens its own database).
  ...(process.env.BUILD_CPUS ? { experimental: { cpus: Number(process.env.BUILD_CPUS) } } : {}),
  // Database drivers run as plain Node packages (PGlite ships WebAssembly files).
  serverExternalPackages: ['@electric-sql/pglite', 'postgres'],
  // The schema is read at runtime: make sure it ships with the server code on hosts like Vercel.
  outputFileTracingIncludes: { '/**': ['./db/schema.sql'] },
  turbopack: {
    root: __dirname,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  // Android app (Trusted Web Activity): Google checks this file to trust the app with our site.
  async rewrites() {
    return [{ source: '/.well-known/assetlinks.json', destination: '/api/assetlinks' }];
  },
  async redirects() {
    // Links to the app file of an earlier version, already sent to people.
    return [{ source: '/app/AlMidrar-LMS-1.3.0.apk', destination: '/app/AlMidrar-LMS-1.3.1.apk', permanent: false }];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Nobody may put our pages in a frame of their site, send our forms elsewhere, or change the base of our links.
      // Not for /api: files and pictures answer with their own, stricter policy, and this one would take its place.
      { source: '/((?!api/).*)', headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'" }] },
      // Search engines: the demo is never indexed (its course text also lives on almidrar.com), so every
      // page says noindex until SITE_INDEXABLE=1 is set on the real company domain. Private pages never are.
      ...(process.env.SITE_INDEXABLE === '1'
        ? ['/dashboard/:path*', '/admin/:path*', '/learn/:path*', '/api/:path*', '/account/:path*'].map((source) => ({
            source,
            headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
          }))
        : [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }]),
      // The app's service worker: always the newest copy, and it may load nothing from other sites.
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;

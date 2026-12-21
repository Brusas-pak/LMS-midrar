import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Ask Chrome/Edge for the exact phone model and Windows version on the next request (the sign-in POST).
  { key: 'Accept-CH', value: 'Sec-CH-UA-Model, Sec-CH-UA-Platform-Version' },
];

// One id per build. Set once on process.env so every build worker inlines the same value.
// Open pages compare it with /api/version and refresh themselves after a new deploy.
process.env.APP_BUILD ||= Date.now().toString(36);

const nextConfig: NextConfig = {
  env: { APP_BUILD: process.env.APP_BUILD },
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
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;

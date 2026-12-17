import 'server-only';
import { headers } from 'next/headers';

/**
 * The site's own address for links in emails. SITE_URL (e.g. https://lms.almidrar.com) wins, so a forged
 * Host header can never put someone else's link in our emails; the request's host is only a fallback for local testing.
 */
export async function siteUrl(): Promise<string> {
  const base = process.env.SITE_URL?.trim().replace(/\/+$/, '') || '';
  if (/^https?:\/\/[^/\s]+$/.test(base)) return base;
  const host = (await headers()).get('host') || 'localhost:3000';
  return `${host.startsWith('localhost') ? 'http' : 'https'}://${host}`;
}

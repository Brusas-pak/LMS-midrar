import type { MetadataRoute } from 'next';

/**
 * robots.txt. Crawling stays allowed so search engines can read the noindex header (next.config.ts)
 * and drop the demo. On the company domain (SITE_INDEXABLE=1) private areas are closed to crawlers.
 */
export default function robots(): MetadataRoute.Robots {
  if (process.env.SITE_INDEXABLE !== '1') return { rules: [{ userAgent: '*', allow: '/' }] };
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/admin', '/learn', '/api', '/account'] }] };
}

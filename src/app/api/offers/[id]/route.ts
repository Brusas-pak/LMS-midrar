import path from 'node:path';
import { getCurrentUser } from '@/lib/auth';
import { CAMPAIGN_ON } from '@/lib/campaigns';
import { queryOne } from '@/lib/db';
import { IMAGE_KEY, IMAGE_TYPES, readStream, statFile } from '@/lib/storage';

/**
 * Picture of a campaign the website shows now; an admin also sees it before it is switched on. Nothing else is served from here; every other picture stays behind sign-in.
 */
export async function GET(_request: Request, ctx: RouteContext<'/api/offers/[id]'>) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('Not found.', { status: 404 });
  const admin = (await getCurrentUser())?.role === 'admin';
  const row = await queryOne<{ image_key: string | null }>(
    `SELECT image_key FROM campaigns WHERE id = $1 AND NOT archived AND ($2::boolean OR (${CAMPAIGN_ON}))`,
    [id, admin]
  );
  const key = row?.image_key;
  if (!key || !IMAGE_KEY.test(key)) return new Response('Not found.', { status: 404 });
  const size = await statFile(key);
  if (size === null) return new Response('Not found.', { status: 404 });
  return new Response(await readStream(key), {
    headers: {
      'Content-Type': IMAGE_TYPES[path.extname(key)],
      'Content-Length': String(size),
      'Cache-Control': admin ? 'private, no-store' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}

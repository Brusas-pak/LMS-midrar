import path from 'node:path';
import { queryOne } from '@/lib/db';
import { IMAGE_KEY, IMAGE_TYPES, readStream, statFile } from '@/lib/storage';

/**
 * Picture of a welfare initiative shown to the public. Nothing else is served from here; every other picture stays behind sign-in.
 */
export async function GET(_request: Request, ctx: RouteContext<'/api/welfare/[id]'>) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('Not found.', { status: 404 });
  const row = await queryOne<{ image_key: string | null }>(
    'SELECT image_key FROM initiatives WHERE id = $1 AND visible AND NOT archived',
    [id]
  );
  const key = row?.image_key;
  if (!key || !IMAGE_KEY.test(key)) return new Response('Not found.', { status: 404 });
  const size = await statFile(key);
  if (size === null) return new Response('Not found.', { status: 404 });
  return new Response(await readStream(key), {
    headers: {
      'Content-Type': IMAGE_TYPES[path.extname(key)],
      'Content-Length': String(size),
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}

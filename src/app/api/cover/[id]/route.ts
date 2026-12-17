import path from 'node:path';
import { queryOne } from '@/lib/db';
import { IMAGE_KEY, IMAGE_TYPES, readStream, statFile } from '@/lib/storage';

/**
 * Cover picture of a batch for the public home page. Only batches that are published or coming soon,
 * and only their cover: every other picture stays behind sign-in at /api/img.
 */
export async function GET(_request: Request, ctx: RouteContext<'/api/cover/[id]'>) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('Not found.', { status: 404 });
  const row = await queryOne<{ cover_key: string | null }>(
    `SELECT b.cover_key FROM batches b JOIN courses c ON c.id = b.course_id
      WHERE b.id = $1 AND NOT b.archived AND NOT c.archived AND b.status IN ('published', 'coming_soon')`,
    [id]
  );
  const key = row?.cover_key;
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

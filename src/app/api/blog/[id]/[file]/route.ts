import path from 'node:path';
import { queryOne } from '@/lib/db';
import { PUBLIC_POST } from '@/lib/blog';
import { IMAGE_KEY, IMAGE_TYPES, readStream, statFile } from '@/lib/storage';

/**
 * A picture of a public blog post: its cover, or one written into its text. The picture must belong to that post,
 * so no other stored picture can be asked for from here.
 */
export async function GET(_request: Request, ctx: RouteContext<'/api/blog/[id]/[file]'>) {
  const p = await ctx.params;
  const id = Number(p.id);
  const key = `images/${p.file}`;
  const no = () => new Response('Not found.', { status: 404 });
  if (!Number.isSafeInteger(id) || id <= 0 || !IMAGE_KEY.test(key)) return no();
  const row = await queryOne(`SELECT 1 FROM blog_posts WHERE id = $1 AND ${PUBLIC_POST} AND (image_key = $2 OR position('](' || $2 || ')' in body) > 0)`, [id, key]);
  if (!row) return no();
  const size = await statFile(key);
  if (size === null) return no();
  return new Response(await readStream(key), {
    headers: {
      'Content-Type': IMAGE_TYPES[path.extname(key)],
      'Content-Length': String(size),
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}

import path from 'node:path';
import { getCurrentUser } from '@/lib/auth';
import { IMAGE_KEY, IMAGE_TYPES, readStream, statFile } from '@/lib/storage';

/** Serves a picture to signed-in users. Only random image names are accepted, nothing else on disk. */
export async function GET(_request: Request, ctx: RouteContext<'/api/img/[name]'>) {
  if (!(await getCurrentUser())) return new Response('Sign in first.', { status: 401 });
  const key = `images/${(await ctx.params).name}`;
  if (!IMAGE_KEY.test(key)) return new Response('Not found.', { status: 404 });
  const size = await statFile(key);
  if (size === null) return new Response('Not found.', { status: 404 });
  return new Response(await readStream(key), {
    headers: {
      'Content-Type': IMAGE_TYPES[path.extname(key)],
      'Content-Length': String(size),
      'Cache-Control': 'private, max-age=86400, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}

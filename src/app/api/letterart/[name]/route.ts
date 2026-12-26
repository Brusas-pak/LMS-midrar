import path from 'node:path';
import { getCurrentUser } from '@/lib/auth';
import { ART_KEY } from '@/lib/letters';
import { IMAGE_TYPES, readStream, statFile } from '@/lib/storage';

/** Letter designs and signatures, for admins only. Anyone else gets the same answer as for a wrong name. */
export async function GET(_request: Request, ctx: { params: Promise<{ name: string }> }) {
  const no = () => new Response('Not found.', { status: 404 });
  const user = await getCurrentUser();
  const key = `letterart/${(await ctx.params).name}`;
  if (user?.role !== 'admin' || !ART_KEY.test(key)) return no();
  const size = await statFile(key);
  if (size === null) return no();
  return new Response(await readStream(key), {
    headers: {
      'Content-Type': IMAGE_TYPES[path.extname(key)],
      'Content-Length': String(size),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}

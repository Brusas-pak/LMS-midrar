import { queryOne } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { IMAGE_TYPES, PHOTO_KEY, readStream } from '@/lib/storage';

/**
 * A profile photo. Only for signed-in people: your own, any staff member's, and staff can see students'.
 * Students never see other students' photos.
 */
export async function GET(_request: Request, ctx: RouteContext<'/api/avatar/[id]'>) {
  const viewer = await getCurrentUser();
  if (!viewer) return new Response('Not found', { status: 404 });
  const id = Math.trunc(Number((await ctx.params).id)) || 0;
  const row = await queryOne<{ photo_key: string | null; role: string }>('SELECT photo_key, role FROM users WHERE id = $1 AND active', [id]);
  const allowed = row && (id === viewer.id || viewer.role !== 'student' || row.role !== 'student');
  if (!allowed || !row.photo_key || !PHOTO_KEY.test(row.photo_key)) return new Response('Not found', { status: 404 });
  const ext = row.photo_key.slice(row.photo_key.lastIndexOf('.'));
  return new Response(await readStream(row.photo_key), {
    headers: {
      'Content-Type': IMAGE_TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}

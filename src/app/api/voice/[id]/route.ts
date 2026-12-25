import type { NextRequest } from 'next/server';
import { queryOne } from '@/lib/db';
import { clientIp, hit, tooMany } from '@/lib/rateLimit';
import { serveFile } from '@/lib/serveFile';
import { IMAGE_KEY, REVIEW_VIDEO_KEY } from '@/lib/storage';

/** A learner's video on the home page (?poster=1 for its picture). Only while the office shows it; nothing else is served here. */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/voice/[id]'>) {
  const v = await hit('reviewVideo', (await clientIp()) ?? 'all');
  if (!v.ok) return tooMany(v.retryAfter);
  const no = () => new Response('Not found.', { status: 404 });
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return no();
  const r = await queryOne<{ video_key: string | null; image_key: string | null }>(
    `SELECT video_key, image_key FROM home_content WHERE id = $1 AND kind = 'review' AND visible AND NOT archived`,
    [id]
  );
  if (request.nextUrl.searchParams.get('poster') === '1') {
    if (!r?.image_key || !IMAGE_KEY.test(r.image_key)) return no();
    return serveFile(request, { file_key: r.image_key, file_name: 'poster', mime: 'image/webp' });
  }
  if (!r?.video_key || !REVIEW_VIDEO_KEY.test(r.video_key)) return no();
  return serveFile(request, { file_key: r.video_key, file_name: 'voice.mp4', mime: r.video_key.endsWith('.webm') ? 'video/webm' : 'video/mp4' });
}

import type { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { clientIp, hit, tooMany } from '@/lib/rateLimit';
import {
  MAX_REVIEW_VIDEO_BYTES, REQUEST_LIMIT, REVIEW_VIDEO_KEY, REVIEW_VIDEO_TYPES, TooLarge,
  discardUpload, looksLikeVideo, newKey, readStream, saveStream, statFile,
} from '@/lib/storage';

const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status });
const LIMIT = Math.min(MAX_REVIEW_VIDEO_BYTES, REQUEST_LIMIT);
const limitText = LIMIT < MAX_REVIEW_VIDEO_BYTES ? 'On this demo site a video can be up to 4 MB.' : 'The video can be up to 60 MB.';

/**
 * The student adds a short video to their own review.
 * PUT /api/review-video/12?name=clip.mp4  (body = the raw file)
 */
export async function PUT(request: NextRequest, ctx: RouteContext<'/api/review-video/[id]'>) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'student') return fail(403, 'Sign in as a student first.');
  const v = await hit('review', user.id);
  if (!v.ok) return tooMany(v.retryAfter);

  const id = Math.trunc(Number((await ctx.params).id)) || 0;
  const review = await queryOne<{ id: string }>('SELECT id FROM course_reviews WHERE id = $1 AND user_id = $2', [id, user.id]);
  if (!review) return fail(404, 'Save your review first.');

  const name = String(request.nextUrl.searchParams.get('name') || '').toLowerCase();
  const ext = Object.keys(REVIEW_VIDEO_TYPES).find((e) => name.endsWith(e));
  if (!ext) return fail(400, 'Use an MP4, MOV or WebM video.');
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > LIMIT) return fail(413, limitText);
  if (!request.body) return fail(400, 'No video received.');

  const mime = REVIEW_VIDEO_TYPES[ext];
  const key = newKey('reviews', mime === 'video/webm' ? 'v.webm' : 'v.mp4');
  let size: number;
  try {
    size = await saveStream(key, request.body, LIMIT);
  } catch (e) {
    if (e instanceof TooLarge) return fail(413, limitText);
    return fail(500, 'Upload stopped before it finished. Try again.');
  }
  if (size === 0 || !(await looksLikeVideo(key))) {
    await discardUpload(key);
    return fail(400, 'This file is not a video.');
  }
  await queryOne(
    `UPDATE course_reviews SET video_key = $2, video_mime = $3, video_size = $4, status = 'pending', reviewed_by = NULL, updated_at = now()
      WHERE id = $1 AND user_id = $5 RETURNING id`,
    [id, key, mime, size, user.id]
  );
  await audit(user.id, 'upload', 'course_review', id, { size });
  revalidatePath('/dashboard/review');
  revalidatePath('/admin/website');
  revalidatePath('/');
  return Response.json({ ok: true });
}

/** Plays a review video: anyone once it is approved; before that only its writer and admins. */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/review-video/[id]'>) {
  const ip = await clientIp();
  const v = await hit('reviewVideo', ip ?? 'all');
  if (!v.ok) return tooMany(v.retryAfter);

  const id = Math.trunc(Number((await ctx.params).id)) || 0;
  const r = await queryOne<{ user_id: string; status: string; video_key: string | null; video_mime: string | null }>(
    'SELECT user_id, status, video_key, video_mime FROM course_reviews WHERE id = $1',
    [id]
  );
  if (!r?.video_key || !REVIEW_VIDEO_KEY.test(r.video_key)) return new Response('Not found.', { status: 404 });
  if (r.status !== 'approved') {
    const user = await getCurrentUser();
    if (!user || (user.role !== 'admin' && Number(r.user_id) !== user.id)) return new Response('Not found.', { status: 404 });
  }
  const size = await statFile(r.video_key);
  if (size === null) return new Response('Not found.', { status: 404 });
  const headers: Record<string, string> = {
    'Content-Type': r.video_mime === 'video/webm' ? 'video/webm' : 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
  };
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(await readStream(r.video_key, { start, end }), {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
    });
  }
  return new Response(await readStream(r.video_key), { headers: { ...headers, 'Content-Length': String(size) } });
}

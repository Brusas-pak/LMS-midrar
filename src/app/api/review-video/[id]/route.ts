import type { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { clientIp, hit, tooMany } from '@/lib/rateLimit';
import {
  MAX_EDITED_VIDEO_BYTES, MAX_REVIEW_VIDEO_BYTES, REQUEST_LIMIT, REVIEW_VIDEO_KEY, REVIEW_VIDEO_TYPES, TooLarge,
  discardUpload, looksLikeVideo, newKey, readStream, saveStream, statFile,
} from '@/lib/storage';

const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status });
const limitFor = (admin: boolean) => Math.min(admin ? MAX_EDITED_VIDEO_BYTES : MAX_REVIEW_VIDEO_BYTES, REQUEST_LIMIT);
const limitText = (admin: boolean) =>
  REQUEST_LIMIT < MAX_REVIEW_VIDEO_BYTES ? 'On this demo site a video can be up to 4 MB.' : `The video can be up to ${admin ? 300 : 60} MB.`;

/**
 * The student adds a short video to their own review, or an admin puts back an edited copy
 * (the student's own video is kept as the original).
 * PUT /api/review-video/12?name=clip.mp4  (body = the raw file)
 */
export async function PUT(request: NextRequest, ctx: RouteContext<'/api/review-video/[id]'>) {
  const user = await getCurrentUser();
  if (!user || (user.role !== 'student' && user.role !== 'admin')) return fail(403, 'Sign in first.');
  const admin = user.role === 'admin';
  const v = await hit(admin ? 'upload' : 'review', user.id);
  if (!v.ok) return tooMany(v.retryAfter);

  const id = Math.trunc(Number((await ctx.params).id)) || 0;
  const review = await queryOne<{ id: string; video_key: string | null }>(
    admin ? 'SELECT id, video_key FROM course_reviews WHERE id = $1' : 'SELECT id, video_key FROM course_reviews WHERE id = $1 AND user_id = $2',
    admin ? [id] : [id, user.id]
  );
  if (!review) return fail(404, admin ? 'Review not found.' : 'Save your review first.');
  if (admin && !review.video_key) return fail(400, 'This review has no video to replace.');
  const LIMIT = limitFor(admin);

  const name = String(request.nextUrl.searchParams.get('name') || '').toLowerCase();
  const ext = Object.keys(REVIEW_VIDEO_TYPES).find((e) => name.endsWith(e));
  if (!ext) return fail(400, 'Use an MP4, MOV or WebM video.');
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > LIMIT) return fail(413, limitText(admin));
  if (!request.body) return fail(400, 'No video received.');

  const mime = REVIEW_VIDEO_TYPES[ext];
  const key = newKey('reviews', mime === 'video/webm' ? 'v.webm' : 'v.mp4');
  let size: number;
  try {
    size = await saveStream(key, request.body, LIMIT);
  } catch (e) {
    if (e instanceof TooLarge) return fail(413, limitText(admin));
    return fail(500, 'Upload stopped before it finished. Try again.');
  }
  if (size === 0 || !(await looksLikeVideo(key))) {
    await discardUpload(key);
    return fail(400, 'This file is not a video.');
  }
  if (admin) {
    // Edited copy: keep the student's own video as the original (only the first time), keep the approval as it is.
    await queryOne(
      `UPDATE course_reviews SET original_video_key = COALESCE(original_video_key, video_key), video_key = $2, video_mime = $3, video_size = $4,
              edited_by = $5, updated_at = now() WHERE id = $1 RETURNING id`,
      [id, key, mime, size, user.id]
    );
    await audit(user.id, 'upload', 'course_review', id, { edited: true, size });
  } else {
    await queryOne(
      `UPDATE course_reviews SET video_key = $2, video_mime = $3, video_size = $4, original_video_key = NULL, edited_by = NULL,
              status = 'pending', reviewed_by = NULL, updated_at = now()
        WHERE id = $1 AND user_id = $5 RETURNING id`,
      [id, key, mime, size, user.id]
    );
    await audit(user.id, 'upload', 'course_review', id, { size });
  }
  revalidatePath('/dashboard/review');
  revalidatePath('/admin/website');
  revalidatePath('/');
  return Response.json({ ok: true });
}

/**
 * Plays a review video: anyone once it is approved; before that only its writer and admins.
 * ?download=1 saves it (writer and admins only); ?original=1 gives admins the student's own video when an edited copy replaced it.
 */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/review-video/[id]'>) {
  const ip = await clientIp();
  const v = await hit('reviewVideo', ip ?? 'all');
  if (!v.ok) return tooMany(v.retryAfter);

  const id = Math.trunc(Number((await ctx.params).id)) || 0;
  const r = await queryOne<{ user_id: string; status: string; video_key: string | null; video_mime: string | null; original_video_key: string | null }>(
    'SELECT user_id, status, video_key, video_mime, original_video_key FROM course_reviews WHERE id = $1',
    [id]
  );
  const sp = request.nextUrl.searchParams;
  const wantsDownload = sp.get('download') === '1';
  const wantsOriginal = sp.get('original') === '1';
  if (!r?.video_key) return new Response('Not found.', { status: 404 });
  if (r.status !== 'approved' || wantsDownload || wantsOriginal) {
    const user = await getCurrentUser();
    const allowed = user && (user.role === 'admin' || (!wantsOriginal && Number(r.user_id) === user.id));
    if (!allowed) return new Response('Not found.', { status: 404 });
  }
  const key = wantsOriginal ? r.original_video_key : r.video_key;
  if (!key || !REVIEW_VIDEO_KEY.test(key)) return new Response('Not found.', { status: 404 });
  const ext = key.endsWith('.webm') ? 'webm' : 'mp4';
  const size = await statFile(key);
  if (size === null) return new Response('Not found.', { status: 404 });
  const headers: Record<string, string> = {
    'Content-Type': ext === 'webm' ? 'video/webm' : 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': wantsDownload ? `attachment; filename="review-${id}${wantsOriginal ? '-original' : ''}.${ext}"` : 'inline',
  };
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(await readStream(key, { start, end }), {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
    });
  }
  return new Response(await readStream(key), { headers: { ...headers, 'Content-Length': String(size) } });
}

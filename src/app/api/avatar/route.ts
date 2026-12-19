import type { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { IMAGE_TYPES, MAX_PHOTO_BYTES, REQUEST_LIMIT, TooLarge, discardUpload, looksLikeImage, newKey, saveStream } from '@/lib/storage';

const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status });

/**
 * The signed-in user sets their own profile photo. Nobody can set another person's.
 * PUT /api/avatar?name=photo.jpg  (body = the image; the browser has already cut it to a small square)
 */
export async function PUT(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail(403, 'Sign in first.');
  const v = await hit('profile', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const name = String(request.nextUrl.searchParams.get('name') || '').toLowerCase();
  const ext = Object.keys(IMAGE_TYPES).find((e) => name.endsWith(e));
  if (!ext) return fail(400, 'Use a JPG, PNG or WebP picture.');
  const limit = Math.min(MAX_PHOTO_BYTES, REQUEST_LIMIT);
  if (Number(request.headers.get('content-length') || 0) > limit) return fail(413, 'The picture can be up to 2 MB.');
  if (!request.body) return fail(400, 'No picture received.');
  const key = newKey('avatars', `p${ext}`);
  try {
    const size = await saveStream(key, request.body, limit);
    if (size === 0 || !(await looksLikeImage(key))) {
      await discardUpload(key);
      return fail(400, 'This file is not a picture.');
    }
  } catch (e) {
    await discardUpload(key);
    return fail(e instanceof TooLarge ? 413 : 500, e instanceof TooLarge ? 'The picture can be up to 2 MB.' : 'Upload stopped. Try again.');
  }
  await queryOne('UPDATE users SET photo_key = $2 WHERE id = $1', [user.id, key]);
  await audit(user.id, 'update_photo', 'user', user.id, {});
  revalidatePath('/', 'layout');
  return Response.json({ ok: true });
}

/** Removes the user's own photo (initials show again). The file itself is kept. */
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return fail(403, 'Sign in first.');
  const v = await hit('profile', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  await queryOne('UPDATE users SET photo_key = NULL WHERE id = $1', [user.id]);
  await audit(user.id, 'remove_photo', 'user', user.id, {});
  revalidatePath('/', 'layout');
  return Response.json({ ok: true });
}

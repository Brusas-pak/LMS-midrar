import type { NextRequest } from 'next/server';
import path from 'node:path';
import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, TooLarge, discardUpload, looksLikeImage, newKey, saveStream } from '@/lib/storage';

const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status });

/**
 * Admin uploads a picture (batch cover, initiative). PUT /api/img?name=photo.jpg, body = the file.
 * Returns { key }; a server action then attaches the key to the batch or initiative.
 */
export async function PUT(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') return fail(403, 'Only admins can upload.');
  {
    const v = await hit('upload', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }
  const name = String(request.nextUrl.searchParams.get('name') || '').slice(0, 200);
  if (!IMAGE_TYPES[path.extname(name).toLowerCase()]) return fail(400, 'Use a JPG, PNG or WebP picture.');
  if (Number(request.headers.get('content-length') || 0) > MAX_IMAGE_BYTES) return fail(413, 'Picture is larger than 5 MB.');
  if (!request.body) return fail(400, 'No file received.');

  const key = newKey('images', name);
  let size = 0;
  try {
    size = await saveStream(key, request.body, MAX_IMAGE_BYTES);
  } catch (e) {
    return e instanceof TooLarge ? fail(413, 'Picture is larger than 5 MB.') : fail(500, 'Upload stopped. Try again.');
  }
  if (!size || !(await looksLikeImage(key))) {
    await discardUpload(key);
    return fail(400, 'This file is not a real picture.');
  }
  return Response.json({ ok: true, key });
}

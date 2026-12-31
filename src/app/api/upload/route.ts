import type { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { folderToAdd } from '@/lib/access';
import { hit, tooMany } from '@/lib/rateLimit';
import { MAX_UPLOAD_BYTES, REQUEST_LIMIT, TooLarge, fileTypeOf, newKey, saveStream } from '@/lib/storage';

const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status });

/**
 * Admin, or the subject's teacher in a folder the office opened to them, uploads one file into a section.
 * PUT /api/upload?section=12&name=notes.pdf&title=Notes&demo=1&download=1  (body = the raw file, streamed to storage)
 */
export async function PUT(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || (user.role !== 'admin' && user.role !== 'trainer')) return fail(403, 'Only staff can upload.');
  {
    const v = await hit('upload', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }

  const params = request.nextUrl.searchParams;
  const sectionId = Number(params.get('section'));
  const name = String(params.get('name') || '').slice(0, 200);
  const title = String(params.get('title') || '').trim().replace(/\s+/g, ' ').slice(0, 150) || name.replace(/\.[^.]+$/, '');

  const demo = params.get('demo') === '1';
  const download = params.get('download') === '1';

  const type = fileTypeOf(name);
  if (!type) return fail(400, 'This file type is not allowed. Use PDF, image, MP4/WebM video, MP3/M4A audio, or Word/PowerPoint/Excel.');
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_UPLOAD_BYTES) return fail(413, 'File is larger than 1 GB.');
  if (declared > REQUEST_LIMIT) return fail(413, 'On this demo site files can be up to 4 MB. The real server takes up to 1 GB.');
  if (!request.body) return fail(400, 'No file received.');

  const section = await folderToAdd(user, sectionId);
  if (!section) return fail(user.role === 'admin' ? 404 : 403, user.role === 'admin' ? 'Section not found.' : 'The office has not opened this folder to you.');

  const key = newKey(`sections/${sectionId}`, name);
  let size: number;
  try {
    size = await saveStream(key, request.body);
  } catch (e) {
    if (e instanceof TooLarge) return fail(413, REQUEST_LIMIT < MAX_UPLOAD_BYTES ? 'On this demo site files can be up to 4 MB.' : 'File is larger than 1 GB.');
    return fail(500, 'Upload stopped before it finished. Try again.');
  }
  if (size === 0) return fail(400, 'The file is empty.');

  const isDemo = demo && type.kind === 'video' && user.role === 'admin'; // only a video can be a free demo, and the office decides
  const row = await queryOne<{ id: string }>(
    `INSERT INTO activities (section_id, kind, title, file_key, file_name, mime, size_bytes, created_by, is_demo, allow_download, sort)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
             COALESCE((SELECT MAX(sort) + 1 FROM activities WHERE section_id = $1), 0))
     RETURNING id`,
    [sectionId, type.kind, title, key, name, type.mime, size, user.id, isDemo, download]
  );
  const id = Number(row!.id);
  await audit(user.id, 'upload', 'activity', id, { sectionId, title, name, size, demo: isDemo, download });
  revalidatePath(`/admin/batches/${section.batch_id}`);
  revalidatePath(`/learn/${section.batch_id}`);
  return Response.json({ ok: true, id });
}

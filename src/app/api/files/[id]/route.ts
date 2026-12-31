import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { serveFile } from '@/lib/serveFile';
import { noteFileView } from '@/lib/fileViews';
import { READ_KINDS } from '@/lib/readable';

/**
 * Serves an uploaded file only to people allowed to see it.
 * Supports byte ranges so videos can be seeked. ?download=1 asks the browser to save it
 * (only when the admin allowed downloads for that item).
 */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/files/[id]'>) {
  const user = await getCurrentUser();
  if (!user) return new Response('Sign in first.', { status: 401 });
  {
    const v = await hit('fileDownload', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }
  const item = await openableActivity(user, Number((await ctx.params).id));
  if (!item || !item.file_key) return new Response('Not found.', { status: 404 });

  const wantsDownload = request.nextUrl.searchParams.get('download') === '1';
  if (wantsDownload && user.role === 'student' && !item.allow_download) {
    return new Response('Download is off for this item.', { status: 403 });
  }
  // Notes are read in the portal's reader, which asks with its own header. Opened any other way (an old link, or our
  // phone app, which would save the file) a student is taken to the reader, so "download off" is really off.
  if (user.role === 'student' && !wantsDownload && READ_KINDS.includes(item.kind)) {
    if (request.headers.get('x-lms-view') !== '1') return new Response(null, { status: 303, headers: { Location: `/learn/${item.batch_id}/read/${item.id}`, 'Cache-Control': 'no-store' } });
    if (item.kind === 'document' && !item.allow_download) return new Response('Download is off for this item.', { status: 403 });
  }
  // Recordings are counted by the player; notes and pictures count when they are opened (not for each part of it).
  const range = request.headers.get('range');
  if (user.role === 'student' && item.kind !== 'video' && item.kind !== 'audio' && (!range || range.startsWith('bytes=0-'))) await noteFileView(user.id, Number(item.id));
  return serveFile(request, { ...item, file_key: item.file_key }, wantsDownload);
}

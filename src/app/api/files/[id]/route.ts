import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { readStream, statFile } from '@/lib/storage';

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

  const size = await statFile(item.file_key);
  if (size === null) return new Response('File missing.', { status: 404 });

  const wantsDownload = request.nextUrl.searchParams.get('download') === '1';
  if (wantsDownload && user.role === 'student' && !item.allow_download) {
    return new Response('Download is off for this item.', { status: 403 });
  }
  const safeName = (item.file_name || 'file').replace(/[^\w.\- ]+/g, '_');
  const headers: Record<string, string> = {
    'Content-Type': item.mime || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${wantsDownload ? 'attachment' : 'inline'}; filename="${safeName}"`,
  };

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (range && (range[1] || range[2])) {
    let start: number;
    let end: number;
    if (range[1]) {
      start = Number(range[1]);
      end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    } else {
      start = Math.max(0, size - Number(range[2])); // last N bytes
      end = size - 1;
    }
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    return new Response(await readStream(item.file_key, { start, end }), {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
    });
  }
  return new Response(await readStream(item.file_key), { headers: { ...headers, 'Content-Length': String(size) } });
}

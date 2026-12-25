import 'server-only';
import { readStream, statFile } from '@/lib/storage';

type Stored = { file_key: string; file_name: string | null; mime: string | null };

/** Sends a stored file, with byte ranges so videos can be seeked. The caller has already checked who may open it. */
export async function serveFile(request: Request, item: Stored, wantsDownload = false) {
  const size = await statFile(item.file_key);
  if (size === null) return new Response('File missing.', { status: 404 });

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

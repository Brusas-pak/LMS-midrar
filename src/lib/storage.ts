import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * Where uploaded files live. Pages never touch files directly: they go through these functions,
 * so only this file changes when storage moves.
 *
 * - Default: a folder on this computer or server (`.data/uploads`). Used locally and on the company server.
 * - Demo on Vercel (no disk there): Supabase Storage, switched on by SUPABASE_URL + SUPABASE_SECRET_KEY
 *   (+ SUPABASE_BUCKET, default "lms"). The bucket must be private; files are only ever served through our routes.
 * - Later: Bunny Storage / Stream, added the same way.
 */

const ROOT = path.join(process.cwd(), '.data', 'uploads');

const SB_URL = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '') || '';
const SB_KEY = process.env.SUPABASE_SECRET_KEY?.trim() || '';
const SB_BUCKET = process.env.SUPABASE_BUCKET?.trim() || 'lms';
const remote = Boolean(SB_URL && SB_KEY);
const sbHeaders = () => ({ apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` });
const sbObject = (key: string, kind: 'object' | 'authenticated' = 'object') =>
  `${SB_URL}/storage/v1/object/${kind === 'authenticated' ? 'authenticated/' : ''}${SB_BUCKET}/${checkKey(key)}`;

/** Keys are made by newKey(); anything else (.., odd characters) is refused. */
function checkKey(key: string) {
  // folder, optional numeric sub-folder (sections/12/…), random hex name: no '..' or odd characters can get in.
  if (!/^[a-z]+(\/\d{1,12})?\/[0-9a-f]{32}\.[a-z0-9]{2,5}$/.test(key)) throw new Error('Bad storage key');
  return key;
}

/** Biggest upload one request can carry. Vercel cuts request bodies at about 4.5 MB. */
export const REQUEST_LIMIT = process.env.VERCEL ? 4 * 1024 * 1024 : Infinity;

/** Allowed uploads: extension → kind and type. Anything else is refused. */
export const FILE_TYPES: Record<string, { kind: 'pdf' | 'image' | 'video' | 'audio' | 'document'; mime: string }> = {
  '.pdf': { kind: 'pdf', mime: 'application/pdf' },
  '.jpg': { kind: 'image', mime: 'image/jpeg' },
  '.jpeg': { kind: 'image', mime: 'image/jpeg' },
  '.png': { kind: 'image', mime: 'image/png' },
  '.webp': { kind: 'image', mime: 'image/webp' },
  '.mp4': { kind: 'video', mime: 'video/mp4' },
  '.webm': { kind: 'video', mime: 'video/webm' },
  '.mp3': { kind: 'audio', mime: 'audio/mpeg' },
  '.m4a': { kind: 'audio', mime: 'audio/mp4' },
  '.docx': { kind: 'document', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  '.pptx': { kind: 'document', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  '.xlsx': { kind: 'document', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
};

export const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB

export function fileTypeOf(name: string) {
  return FILE_TYPES[path.extname(name).toLowerCase()] ?? null;
}

/** A new random storage key. The uploader's file name is never part of the path. */
export function newKey(folder: string, name: string) {
  const ext = path.extname(name).toLowerCase();
  return `${folder}/${crypto.randomBytes(16).toString('hex')}${ext}`;
}

function fullPath(key: string) {
  const p = path.resolve(ROOT, key);
  if (!p.startsWith(ROOT + path.sep)) throw new Error('Bad storage key');
  return p;
}

export class TooLarge extends Error {}

/** Streams the body to storage without holding it in memory (on disk). Returns the size in bytes. */
export async function saveStream(key: string, body: ReadableStream<Uint8Array>, maxBytes = MAX_UPLOAD_BYTES) {
  if (remote) return saveRemote(key, body, Math.min(maxBytes, REQUEST_LIMIT));
  const target = fullPath(key);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  let size = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      size += chunk.length;
      if (size > maxBytes) done(new TooLarge('File is too large'));
      else done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as never), counter, fs.createWriteStream(target));
  } catch (e) {
    fs.rmSync(target, { force: true }); // half-written upload, never recorded in the database
    throw e;
  }
  return size;
}

async function saveRemote(key: string, body: ReadableStream<Uint8Array>, maxBytes: number) {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new TooLarge('File is too large');
    }
    parts.push(value);
  }
  const res = await fetch(sbObject(key), {
    method: 'POST',
    headers: { ...sbHeaders(), 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' },
    body: Buffer.concat(parts),
  });
  if (!res.ok) throw new Error(`Storage upload failed (${res.status})`);
  return size;
}

/** File size in bytes, or null when the file is not there. */
export async function statFile(key: string): Promise<number | null> {
  if (remote) {
    const res = await fetch(sbObject(key, 'authenticated'), { method: 'HEAD', headers: sbHeaders(), cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    const n = Number(res.headers.get('content-length'));
    return res.ok && Number.isFinite(n) ? n : null;
  }
  try {
    return fs.statSync(fullPath(key)).size;
  } catch {
    return null;
  }
}

/** A readable stream of the whole file or a byte range (for video seeking). */
export async function readStream(key: string, range?: { start: number; end: number }): Promise<ReadableStream<Uint8Array>> {
  if (remote) {
    const res = await fetch(sbObject(key, 'authenticated'), {
      headers: { ...sbHeaders(), ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}) },
      cache: 'no-store',
    });
    if (!res.ok || !res.body) throw new Error(`Storage read failed (${res.status})`);
    return res.body;
  }
  return Readable.toWeb(fs.createReadStream(fullPath(key), range)) as ReadableStream<Uint8Array>;
}


// ── Pictures (batch covers, welfare initiatives) ─────────────────────────────
// Not secret, so served to anyone signed in; names are random so they cannot be guessed.

export const IMAGE_TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const PHOTO_KEY = /^avatars\/[0-9a-f]{32}\.(jpg|jpeg|png|webp)$/;
export const IMAGE_KEY = /^images\/[0-9a-f]{32}\.(jpg|jpeg|png|webp)$/;

/** True when the file's first bytes really are a JPEG, PNG or WebP (the extension alone is not trusted). */
export async function looksLikeImage(key: string): Promise<boolean> {
  if (remote) {
    try {
      const res = await fetch(sbObject(key, 'authenticated'), { headers: { ...sbHeaders(), Range: 'bytes=0-11' }, cache: 'no-store', signal: AbortSignal.timeout(15_000) });
      return res.ok && isImageHead(Buffer.from(await res.arrayBuffer()));
    } catch {
      return false;
    }
  }
  let fd: number | undefined;
  try {
    fd = fs.openSync(fullPath(key), 'r');
    const b = Buffer.alloc(12);
    fs.readSync(fd, b, 0, 12, 0);
    return isImageHead(b);
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function isImageHead(b: Buffer) {
  {
    const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    const png = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const webp = b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
    return jpeg || png || webp;
  }
}

/** Removes a file that was refused right after upload (never one recorded in the database). */
export async function discardUpload(key: string) {
  if (remote) {
    await fetch(sbObject(key), { method: 'DELETE', headers: sbHeaders() }).catch(() => {});
    return;
  }
  fs.rmSync(fullPath(key), { force: true });
}

// ── Short review videos ──────────────────────────────────────────────────────

export const REVIEW_VIDEO_TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.mov': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm' };
export const MAX_REVIEW_VIDEO_BYTES = 60 * 1024 * 1024;
export const MAX_EDITED_VIDEO_BYTES = 300 * 1024 * 1024; // the office's edited copy may be longer or sharper
export const REVIEW_VIDEO_KEY = /^reviews\/[0-9a-f]{32}\.(mp4|webm)$/;

/** True when the file's first bytes really are an MP4/MOV (ftyp box) or WebM (EBML) video. */
export async function looksLikeVideo(key: string): Promise<boolean> {
  let b: Buffer;
  try {
    if (remote) {
      const res = await fetch(sbObject(key, 'authenticated'), { headers: { ...sbHeaders(), Range: 'bytes=0-11' }, cache: 'no-store', signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return false;
      b = Buffer.from(await res.arrayBuffer());
    } else {
      const fd = fs.openSync(fullPath(key), 'r');
      b = Buffer.alloc(12);
      try {
        fs.readSync(fd, b, 0, 12, 0);
      } finally {
        fs.closeSync(fd);
      }
    }
  } catch {
    return false;
  }
  const mp4 = b.toString('latin1', 4, 8) === 'ftyp';
  const webm = b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  return mp4 || webm;
}

import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * Where uploaded files live.
 *
 * Now: a folder on this computer (`.data/uploads`), so everything works without any account.
 * Later: Bunny Storage (PDFs, images) and Bunny Stream (videos), switched on by env variables.
 * Pages never touch files directly: they go through these functions, so only this file changes.
 */

const ROOT = path.join(process.cwd(), '.data', 'uploads');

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

/** Streams the body to storage without holding it in memory. Returns the size in bytes. */
export async function saveStream(key: string, body: ReadableStream<Uint8Array>, maxBytes = MAX_UPLOAD_BYTES) {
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

export function statFile(key: string) {
  try {
    return fs.statSync(fullPath(key)).size;
  } catch {
    return null;
  }
}

/** A readable stream of the whole file or a byte range (for video seeking). */
export function readStream(key: string, range?: { start: number; end: number }) {
  return Readable.toWeb(fs.createReadStream(fullPath(key), range)) as ReadableStream<Uint8Array>;
}


// ── Pictures (batch covers, welfare initiatives) ─────────────────────────────
// Not secret, so served to anyone signed in; names are random so they cannot be guessed.

export const IMAGE_TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_KEY = /^images\/[0-9a-f]{32}\.(jpg|jpeg|png|webp)$/;

/** True when the file's first bytes really are a JPEG, PNG or WebP (the extension alone is not trusted). */
export function looksLikeImage(key: string) {
  let fd: number | undefined;
  try {
    fd = fs.openSync(fullPath(key), 'r');
    const b = Buffer.alloc(12);
    fs.readSync(fd, b, 0, 12, 0);
    const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    const png = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const webp = b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
    return jpeg || png || webp;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** Removes a file that was refused right after upload (never one recorded in the database). */
export function discardUpload(key: string) {
  fs.rmSync(fullPath(key), { force: true });
}

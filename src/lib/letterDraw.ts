'use client';

import { LETTER_FIELDS, artUrl, type LetterDesign, type LetterField, type LetterValues } from '@/lib/letters';

/**
 * Draws a letter in the browser: the design picture, then the text and signature. The same drawing is the
 * designer's preview, the print and the PDF, so what the office sees is what the student gets.
 */
const ARABIC = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
const pictures = new Map<string, Promise<HTMLImageElement>>();

function loadPicture(url: string) {
  let p = pictures.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        pictures.delete(url);
        reject(new Error('A picture of this letter did not load. Try again.'));
      };
      img.src = url;
    });
    pictures.set(url, p);
  }
  return p;
}

function family(font: LetterDesign['font'], text: string) {
  const v = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  // Urdu and Arabic names always use Amiri: the other font has no such letters.
  return font === 'serif' || ARABIC.test(text) ? `${v('--font-urdu') || 'serif'}, serif` : `${v('--font-ui') || 'sans-serif'}, sans-serif`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/** Height of each field as drawn, in % of the page (for the designer's drag boxes). */
export type Drawn = Partial<Record<LetterField, number>>;

export async function drawLetter(canvas: HTMLCanvasElement, d: LetterDesign, values: LetterValues, maxWidth = d.width, stale?: () => boolean): Promise<Drawn> {
  const W = Math.min(d.width, maxWidth);
  const H = Math.round((d.height * W) / d.width);
  const [page, signature] = await Promise.all([loadPicture(artUrl(d.imageKey)), values.signature ? loadPicture(values.signature) : null]);
  const on = LETTER_FIELDS.filter((f) => d.fields[f].on && values[f]);
  await Promise.all(on.filter((f) => f !== 'signature').map((f) => document.fonts.load(`${d.fields[f].bold ? 700 : 400} 20px ${family(d.font, values[f]!)}`, values[f]).catch(() => {})));
  if (stale?.()) return {};
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(page, 0, 0, W, H);
  ctx.fillStyle = d.color;
  ctx.textBaseline = 'middle';
  const drawn: Drawn = {};
  for (const f of on) {
    const b = d.fields[f];
    const left = (b.x / 100) * W, top = (b.y / 100) * H, width = (b.w / 100) * W;
    if (f === 'signature') {
      const h = (signature!.naturalHeight / signature!.naturalWidth) * width;
      ctx.drawImage(signature!, left, top, width, h);
      drawn[f] = (h / H) * 100;
      continue;
    }
    const size = (b.size / 100) * W, line = size * 1.3;
    ctx.font = `${b.bold ? 700 : 400} ${size}px ${family(d.font, values[f]!)}`;
    ctx.textAlign = b.align;
    ctx.direction = ARABIC.test(values[f]!) ? 'rtl' : 'ltr';
    const x = b.align === 'left' ? left : b.align === 'right' ? left + width : left + width / 2;
    const lines = wrap(ctx, values[f]!, width);
    lines.forEach((t, i) => ctx.fillText(t, x, top + line * (i + 0.5), width)); // one very long word is squeezed, never cut
    drawn[f] = ((line * lines.length) / H) * 100;
  }
  return drawn;
}

export const LETTER_MAX = 3.6 * 1024 * 1024; // the demo host takes about 4 MB per request

/** The finished letter as one flat picture: the signature cannot be taken out of it as its own file. */
export async function letterPicture(d: LetterDesign, values: LetterValues): Promise<Blob> {
  const c = document.createElement('canvas');
  await drawLetter(c, d, values);
  for (const q of [0.93, 0.86, 0.78, 0.65]) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (b && b.size <= LETTER_MAX) return b;
  }
  throw new Error('This letter is too large to save. Use a simpler design picture.');
}

// ── Pictures the admin uploads ──────────────────────────────────────────────

async function openFile(file: File) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG or JPG picture.');
  if (file.size > 25 * 1024 * 1024) throw new Error('This picture is too large (25 MB at most).');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('This picture could not be opened.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasOf(img: HTMLImageElement, maxSide: number) {
  const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s));
  c.height = Math.max(1, Math.round(img.naturalHeight * s));
  return c;
}

async function sendArt(blob: Blob, name: string): Promise<string> {
  const r = await fetch(`/api/letterart?name=${name}`, { method: 'PUT', body: blob }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { ok?: boolean; key?: string; error?: string } | null;
  if (!j?.ok || !j.key) throw new Error(j?.error || 'The picture was not saved. Check your connection and try again.');
  return j.key;
}

/** A design: kept sharp for print (A4 at 300 dpi), under the size limit. */
export async function uploadDesign(file: File) {
  const img = await openFile(file);
  if (Math.max(img.naturalWidth, img.naturalHeight) < 1100) throw new Error('This picture is too small for printing. Use about 2480 × 3508 pixels (A4).');
  for (const side of [3508, 3000, 2480]) {
    const c = canvasOf(img, side);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.92, 0.85, 0.78]) {
      const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
      if (b && b.size <= 2.5 * 1024 * 1024) return { imageKey: await sendArt(b, 'design.jpg'), width: c.width, height: c.height };
    }
  }
  throw new Error('This design could not be made small enough. Try a simpler picture.');
}

/** A signature: the white paper is made see-through and the empty edges are cut off. */
export async function uploadSignature(file: File) {
  const img = await openFile(file);
  const c = canvasOf(img, 900);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let i = 0; i < px.length; i += 4) {
    const light = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    if (light > 225) px[i + 3] = 0;
    else if (light > 170) px[i + 3] = Math.round((px[i + 3] * (225 - light)) / 55); // ink fades in, so edges stay smooth
    if (px[i + 3] > 20) {
      const p = i / 4, x = p % c.width, y = (p - x) / c.width;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) throw new Error('No signature was found in this picture.');
  ctx.putImageData(data, 0, 0);
  const x = Math.max(0, x0 - 6), y = Math.max(0, y0 - 6);
  const out = document.createElement('canvas');
  out.width = Math.min(c.width, x1 + 7) - x;
  out.height = Math.min(c.height, y1 + 7) - y;
  out.getContext('2d')!.drawImage(c, -x, -y);
  const b = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
  if (!b || b.size > 1024 * 1024) throw new Error('This signature picture is too large. Crop it closer to the signature.');
  return sendArt(b, 'signature.png');
}

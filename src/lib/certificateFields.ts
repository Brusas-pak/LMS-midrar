/**
 * What can be printed on a certificate template, and where. Shared by the server (to check input)
 * and the browser (to draw). Positions are fractions of the picture, so they fit any image size.
 */
export type FieldName = 'name' | 'course' | 'date' | 'code' | 'qr';
export type FontName = 'serif' | 'sans' | 'script';

export type Field = {
  on: boolean;
  x: number; // centre, 0..1 of width
  y: number; // middle, 0..1 of height
  size: number; // text: letter height as a fraction of picture height; qr: side as a fraction of height
  color: string; // #rrggbb
  font: FontName;
  bold: boolean;
  maxWidth: number; // longest line as a fraction of width: longer names shrink to fit
};

export type Fields = Record<FieldName, Field>;

export const FIELD_LABEL: Record<FieldName, string> = {
  name: 'Student name',
  course: 'Course',
  date: 'Date',
  code: 'Verify code',
  qr: 'QR code',
};

export const FIELD_ORDER: FieldName[] = ['name', 'course', 'date', 'code', 'qr'];

export const DEFAULT_FIELDS: Fields = {
  name: { on: true, x: 0.5, y: 0.45, size: 0.06, color: '#1f2937', font: 'script', bold: false, maxWidth: 0.6 },
  course: { on: false, x: 0.5, y: 0.58, size: 0.03, color: '#1f2937', font: 'serif', bold: false, maxWidth: 0.6 },
  date: { on: true, x: 0.5, y: 0.66, size: 0.022, color: '#1f2937', font: 'serif', bold: false, maxWidth: 0.4 },
  code: { on: true, x: 0.5, y: 0.94, size: 0.014, color: '#4b5563', font: 'sans', bold: false, maxWidth: 0.6 },
  qr: { on: false, x: 0.9, y: 0.85, size: 0.12, color: '#111827', font: 'sans', bold: false, maxWidth: 0.2 },
};

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/** Keeps only known fields and safe values; anything odd falls back to the default. */
export function cleanFields(input: unknown): Fields {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, Record<string, unknown> | undefined>;
  const out = {} as Fields;
  for (const k of FIELD_ORDER) {
    const d = DEFAULT_FIELDS[k];
    const f = src[k] && typeof src[k] === 'object' ? src[k]! : {};
    out[k] = {
      on: typeof f.on === 'boolean' ? f.on : d.on,
      x: num(f.x, 0, 1, d.x),
      y: num(f.y, 0, 1, d.y),
      size: num(f.size, 0.005, k === 'qr' ? 0.4 : 0.2, d.size),
      color: typeof f.color === 'string' && /^#[0-9a-f]{6}$/i.test(f.color) ? f.color.toLowerCase() : d.color,
      font: f.font === 'serif' || f.font === 'sans' || f.font === 'script' ? f.font : d.font,
      bold: typeof f.bold === 'boolean' ? f.bold : d.bold,
      maxWidth: num(f.maxWidth, 0.05, 1, d.maxWidth),
    };
  }
  return out;
}

/** "15 December 2026" */
export function certDate(isoDate: string) {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

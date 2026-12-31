/**
 * Reads the text of a timetable (Word .docx or PDF) as lines of cells, in the browser of the admin.
 * The file never goes to the server, so a broken or harmful file cannot reach it: only the classes read are sent.
 */
import { strFromU8, unzipSync } from 'fflate';
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFStream, type PDFObject } from 'pdf-lib';

export class TimetableFileError extends Error {}
const MAX_FILE = 15 * 1024 * 1024;
const MAX_TEXT = 40 * 1024 * 1024;

export async function linesOfFile(name: string, bytes: Uint8Array): Promise<string[][]> {
  if (bytes.length > MAX_FILE) throw new TimetableFileError('This file is larger than 15 MB. A timetable is much smaller: is it the right file?');
  const head = strFromU8(bytes.subarray(0, 1024), true);
  if (head.includes('%PDF-')) return pdfLines(bytes);
  if (head.startsWith('PK')) return docxLines(bytes);
  if (/\.doc$/i.test(name)) throw new TimetableFileError('This is an old Word file (.doc). Open it in Word, save it as .docx or PDF, and choose that.');
  throw new TimetableFileError('Choose a Word file (.docx) or a PDF.');
}

/* ---------------------------------------------------------------- Word */

const entity = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d, x, n) => (d || x ? String.fromCodePoint(Math.min(0x10ffff, d ? Number(d) : parseInt(x, 16))) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[n] ?? all));

export function docxLines(bytes: Uint8Array): string[][] {
  let xml = '';
  try {
    const files = unzipSync(bytes, { filter: (f) => f.name === 'word/document.xml' && f.originalSize <= MAX_TEXT });
    xml = files['word/document.xml'] ? strFromU8(files['word/document.xml']) : '';
  } catch {
    throw new TimetableFileError('This Word file could not be opened. Save it again in Word and retry.');
  }
  if (!xml) throw new TimetableFileError('This is not a Word document. Choose a .docx or a PDF.');
  xml = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '');
  const lines: string[][] = [];
  let row: string[] | null = null;
  let cell = '';
  let para = '';
  let depth = 0; // a table inside a cell counts as that cell's text
  for (const m of xml.matchAll(/<(\/?)w:(tbl|tr|tc|p|tab|br|cr)(?=[\s/>])[^>]*?(\/?)>|<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)) {
    if (m[4] !== undefined) {
      para += entity(m[4]);
      continue;
    }
    const close = m[1] === '/';
    if (m[2] === 'tab' || m[2] === 'br' || m[2] === 'cr') para += ' ';
    else if (m[2] === 'tbl') depth += close ? -1 : 1;
    else if (m[2] === 'tr' && depth === 1) {
      if (close && row) lines.push(row);
      row = close ? null : [];
    } else if (m[2] === 'tc' && depth === 1) {
      if (close) row?.push(cell);
      cell = '';
    } else if (m[2] === 'p' && (close || m[3])) {
      if (depth > 0) cell += `${cell ? ' ' : ''}${para}`;
      else if (para.trim()) lines.push([para]);
      para = '';
    }
  }
  return lines;
}

/* ----------------------------------------------------------------- PDF */

type Piece = { x: number; y: number; w: number; size: number; text: string };
type Rule = { x1: number; x2: number; y: number };
type M = [number, number, number, number, number, number];
type Font = { two: boolean; width: (code: number) => number; text: (code: number) => string };
type Op = { op: string; args: Arg[] };
type Arg = number | string | Uint8Array | (number | Uint8Array)[];

const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];

/** Windows' own letters 128 to 159; the rest of its table is Latin-1. */
const WIN = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const winChar = (c: number) => (c >= 128 && c < 160 ? WIN[c - 128] : String.fromCharCode(c));

/** The drawing steps of a page. Pictures inside it are jumped over. */
function* steps(b: Uint8Array): Generator<Op> {
  let i = 0;
  let args: Arg[] = [];
  let arr: (number | Uint8Array)[] | null = null;
  const space = (c: number) => c === 32 || (c >= 9 && c <= 13) || c === 0;
  const special = (c: number) => space(c) || c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
  const put = (v: number | Uint8Array | string) => {
    if (arr) {
      if (typeof v !== 'string') arr.push(v);
    } else if (args.length < 40) args.push(v);
  };
  while (i < b.length) {
    const c = b[i];
    if (space(c)) i++;
    else if (c === 37) while (i < b.length && b[i] !== 10 && b[i] !== 13) i++;
    else if (c === 40) {
      const s: number[] = [];
      let open = 1;
      i++;
      while (i < b.length) {
        const d = b[i++];
        if (d === 92) {
          const e = b[i++];
          if (e >= 48 && e <= 55) {
            let n = e - 48;
            for (let k = 0; k < 2 && b[i] >= 48 && b[i] <= 55; k++) n = n * 8 + b[i++] - 48;
            s.push(n & 255);
          } else if (e === 13) {
            if (b[i] === 10) i++;
          } else if (e !== 10) s.push(({ 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 } as Record<number, number>)[e] ?? e);
          continue;
        }
        if (d === 40) open++;
        if (d === 41 && --open === 0) break;
        s.push(d);
      }
      put(Uint8Array.from(s));
    } else if (c === 60 && b[i + 1] !== 60) {
      let h = '';
      i++;
      while (i < b.length && b[i] !== 62) {
        if (!space(b[i])) h += String.fromCharCode(b[i]);
        i++;
      }
      i++;
      if (h.length % 2) h += '0';
      put(Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16) || 0));
    } else if (c === 91) {
      arr = [];
      i++;
    } else if (c === 93) {
      if (arr) args.push(arr);
      arr = null;
      i++;
    } else if (c === 47) {
      let n = '';
      i++;
      while (i < b.length && !special(b[i])) n += String.fromCharCode(b[i++]);
      put(n.replace(/#([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))));
    } else if (special(c)) i++;
    else {
      let w = '';
      while (i < b.length && !special(b[i])) w += String.fromCharCode(b[i++]);
      if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(w)) put(Number(w));
      else if (/^[a-zA-Z'"*0-9]+$/.test(w)) {
        if (w === 'BI') {
          while (i < b.length && !(space(b[i]) && b[i + 1] === 69 && b[i + 2] === 73 && (i + 3 >= b.length || space(b[i + 3])))) i++;
          i += 3;
        } else yield { op: w, args };
        args = [];
        arr = null;
      }
    }
  }
}

/** The letters behind the codes of a font that has its own numbering. */
function toUnicode(cmap: string) {
  const map = new Map<number, string>();
  const str = (h: string) => (h.match(/.{4}/g) ?? [h]).map((x) => String.fromCharCode(parseInt(x, 16) || 0)).join('');
  for (const part of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of part[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) map.set(parseInt(m[1], 16), str(m[2]));
  for (const part of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const m of part[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(?:<([0-9a-f]+)>|\[([^\]]*)\])/gi)) {
      const from = parseInt(m[1], 16);
      const to = Math.min(parseInt(m[2], 16), from + 65535);
      const list = m[4]?.match(/[0-9a-f]+/gi);
      for (let c = from; c <= to; c++) {
        if (list) {
          if (list[c - from]) map.set(c, str(list[c - from]));
        } else {
          const s = str(m[3]);
          map.set(c, s.slice(0, -1) + String.fromCharCode(s.charCodeAt(s.length - 1) + c - from));
        }
      }
    }
  return map;
}

async function pdfLines(bytes: Uint8Array): Promise<string[][]> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false });
  } catch (e) {
    if (/encrypt/i.test(String(e))) throw new TimetableFileError('This PDF is locked with a password. Choose one that is not locked, or the Word file.');
    throw new TimetableFileError('This PDF could not be opened. Choose it again, or the Word file.');
  }
  const ctx = doc.context;
  const look = (o: PDFObject | undefined) => (o ? ctx.lookup(o) : undefined);
  const get = (d: PDFDict | undefined, k: string) => look(d?.get(PDFName.of(k)));
  const num = (o: PDFObject | undefined) => (o instanceof PDFNumber ? o.asNumber() : undefined);
  let budget = MAX_TEXT;
  const data = (s: PDFObject | undefined) => {
    if (!(s instanceof PDFRawStream)) return new Uint8Array();
    const out = decodePDFRawStream(s).decode();
    budget -= out.length;
    if (budget < 0) throw new TimetableFileError('This PDF is too large to read. Choose the Word file.');
    return out;
  };
  const fonts = new Map<PDFObject, Font>();
  const fontOf = (d: PDFObject | undefined): Font | null => {
    if (!(d instanceof PDFDict)) return null;
    const had = fonts.get(d);
    if (had) return had;
    const tu = get(d, 'ToUnicode');
    const map = tu instanceof PDFRawStream ? toUnicode(strFromU8(data(tu), true)) : new Map<number, string>();
    const two = String(get(d, 'Subtype')) === '/Type0';
    const widths = new Map<number, number>();
    let usual = 500;
    if (two) {
      const kids = get(d, 'DescendantFonts');
      const kid = kids instanceof PDFArray ? look(kids.get(0)) : undefined;
      const cid = kid instanceof PDFDict ? kid : undefined;
      usual = num(get(cid, 'DW')) ?? 1000;
      const w = get(cid, 'W');
      if (w instanceof PDFArray) {
        const a = w.asArray().map(look);
        for (let i = 0; i < a.length; ) {
          const first = num(a[i]) ?? 0;
          const next = a[i + 1];
          if (next instanceof PDFArray) {
            next.asArray().forEach((x, k) => widths.set(first + k, num(look(x)) ?? usual));
            i += 2;
          } else {
            for (let c = first; c <= Math.min(num(next) ?? first, first + 65535); c++) widths.set(c, num(a[i + 2]) ?? usual);
            i += 3;
          }
        }
      }
    } else {
      const w = get(d, 'Widths');
      const first = num(get(d, 'FirstChar')) ?? 0;
      if (w instanceof PDFArray) w.asArray().forEach((x, k) => widths.set(first + k, num(look(x)) ?? usual));
    }
    const enc = get(d, 'Encoding');
    const diff = new Map<number, string>();
    const dl = enc instanceof PDFDict ? get(enc, 'Differences') : undefined;
    if (dl instanceof PDFArray) {
      let c = 0;
      const NAMES: Record<string, string> = { space: ' ', colon: ':', hyphen: '-', parenleft: '(', parenright: ')', period: '.', comma: ',', ampersand: '&', slash: '/', quotesingle: "'", quoteright: '’', endash: '–', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
      for (const x of dl.asArray()) {
        const v = look(x);
        if (v instanceof PDFNumber) c = v.asNumber();
        else if (v instanceof PDFName) {
          const n = v.asString().slice(1);
          diff.set(c++, NAMES[n] ?? (n.length === 1 ? n : ''));
        }
      }
    }
    const f: Font = { two, width: (c) => widths.get(c) ?? usual, text: (c) => map.get(c) ?? diff.get(c) ?? (two ? '' : winChar(c)) };
    fonts.set(d, f);
    return f;
  };

  const lines: string[][] = [];
  let letters = 0;
  for (const page of doc.getPages().slice(0, 30)) {
    const pieces: Piece[] = [];
    const rules: Rule[] = [];
    const draw = (content: Uint8Array, res: PDFDict | undefined, start: M, depth: number) => {
      const fontsHere = get(res, 'Font');
      const forms = get(res, 'XObject');
      let m = start;
      const stack: { m: M; font: Font | null; size: number; tc: number; tw: number; th: number; tl: number }[] = [];
      let font: Font | null = null;
      let [size, tc, tw, th, tl] = [0, 0, 0, 1, 0];
      let tm: M = [1, 0, 0, 1, 0, 0];
      let lm = tm;
      let at: [number, number] = [0, 0];
      const go = (x: number, y: number) => {
        lm = mul([1, 0, 0, 1, x, y], lm);
        tm = lm;
      };
      const show = (s: Uint8Array) => {
        if (!font) return;
        const from = mul(tm, m);
        let text = '';
        let w = 0;
        for (let i = 0; i < s.length; i += font.two ? 2 : 1) {
          const c = font.two ? (s[i] << 8) | (s[i + 1] ?? 0) : s[i];
          text += font.text(c);
          w += ((font.width(c) / 1000) * size + tc + (!font.two && c === 32 ? tw : 0)) * th;
        }
        tm = mul([1, 0, 0, 1, w, 0], tm);
        const to = mul(tm, m);
        if (text && pieces.length < 60_000) pieces.push({ x: from[4], y: from[5], w: Math.max(0, to[4] - from[4]), size: Math.abs(size * Math.hypot(from[2], from[3])) || 1, text });
      };
      const rule = (x1: number, y1: number, x2: number, y2: number) => {
        const a = mul([1, 0, 0, 1, x1, y1], m);
        const b = mul([1, 0, 0, 1, x2, y2], m);
        if (Math.abs(a[5] - b[5]) <= 2.5 && Math.abs(a[4] - b[4]) > 8 && rules.length < 20_000) rules.push({ x1: Math.min(a[4], b[4]), x2: Math.max(a[4], b[4]), y: (a[5] + b[5]) / 2 });
      };
      for (const { op, args } of steps(content)) {
        const n = args.map((a) => (typeof a === 'number' ? a : 0));
        switch (op) {
          case 'q': if (stack.length < 200) stack.push({ m, font, size, tc, tw, th, tl }); break;
          case 'Q': { const s = stack.pop(); if (s) ({ m, font, size, tc, tw, th, tl } = s); break; }
          case 'cm': if (n.length >= 6) m = mul(n.slice(0, 6) as M, m); break;
          case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break;
          case 'Tm': if (n.length >= 6) tm = lm = n.slice(0, 6) as M; break;
          case 'Td': go(n[0] ?? 0, n[1] ?? 0); break;
          case 'TD': tl = -(n[1] ?? 0); go(n[0] ?? 0, n[1] ?? 0); break;
          case 'T*': go(0, -tl); break;
          case 'TL': tl = n[0] ?? 0; break;
          case 'Tc': tc = n[0] ?? 0; break;
          case 'Tw': tw = n[0] ?? 0; break;
          case 'Tz': th = (n[0] ?? 100) / 100; break;
          case 'Tf': font = fontsHere instanceof PDFDict ? fontOf(get(fontsHere, String(args[0]))) : null; size = n[1] ?? 0; break;
          case 'Tj': if (args[0] instanceof Uint8Array) show(args[0]); break;
          case "'": case '"': {
            if (op === '"') [tw, tc] = [n[0] ?? 0, n[1] ?? 0];
            go(0, -tl);
            const s = args[args.length - 1];
            if (s instanceof Uint8Array) show(s);
            break;
          }
          case 'TJ':
            if (Array.isArray(args[0])) for (const a of args[0]) if (a instanceof Uint8Array) show(a); else tm = mul([1, 0, 0, 1, (-a / 1000) * size * th, 0], tm);
            break;
          case 'm': at = [n[0] ?? 0, n[1] ?? 0]; break;
          case 'l': rule(at[0], at[1], n[0] ?? 0, n[1] ?? 0); at = [n[0] ?? 0, n[1] ?? 0]; break;
          case 're': {
            const [x, y, w, h] = [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 0];
            if (Math.abs(h) <= 2.5) rule(x, y + h / 2, x + w, y + h / 2);
            break;
          }
          case 'Do': {
            const f = forms instanceof PDFDict ? get(forms, String(args[0])) : undefined;
            if (depth < 4 && f instanceof PDFStream && String(get(f.dict, 'Subtype')) === '/Form') {
              const mt = get(f.dict, 'Matrix');
              const own = mt instanceof PDFArray && mt.size() === 6 ? (mt.asArray().map((x) => num(look(x)) ?? 0) as M) : ([1, 0, 0, 1, 0, 0] as M);
              const r = get(f.dict, 'Resources');
              draw(data(f), r instanceof PDFDict ? r : res, mul(own, m), depth + 1);
            }
            break;
          }
        }
      }
    };
    const c = look(page.node.get(PDFName.of('Contents')));
    const parts = c instanceof PDFArray ? c.asArray().map(look) : [c];
    const chunks = parts.map(data);
    const whole = new Uint8Array(chunks.reduce((s, x) => s + x.length + 1, 0));
    let o = 0;
    for (const x of chunks) {
      whole.set(x, o);
      o += x.length;
      whole[o++] = 10;
    }
    draw(whole, page.node.Resources(), [1, 0, 0, 1, 0, 0], 0);
    letters += pieces.reduce((s, p) => s + p.text.trim().length, 0);
    lines.push(...pageLines(pieces, rules));
  }
  if (letters < 10) throw new TimetableFileError('This PDF is only a picture (a scan or a photo), so there is no text to read. Choose the Word file or the PDF made from it.');
  return lines;
}

type Part = { x1: number; x2: number; y: number; size: number; text: string };

/** Text on a page as rows: what stands between two ruled lines of a table is one row, whatever wraps inside a cell. */
function pageLines(pieces: Piece[], rules: Rule[]): string[][] {
  // Letters to parts: pieces beside each other on one line, broken where a wide gap (another cell) stands.
  const sorted = pieces.filter((p) => p.text).sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Piece[][] = [];
  for (const p of sorted) {
    const r = rows[rows.length - 1];
    if (r && Math.abs(r[0].y - p.y) < 0.4 * Math.max(p.size, 4)) r.push(p);
    else rows.push([p]);
  }
  const edges = [...rules].sort((a, b) => b.y - a.y);
  const parts: Part[][] = rows.map((r) => {
    const out: Part[] = [];
    let end = -Infinity;
    for (const p of r.sort((a, b) => a.x - b.x)) {
      const last = out[out.length - 1];
      const gap = p.x - end;
      if (last && gap < p.size) last.text += (gap > 0.17 * p.size && !/\s$/.test(last.text) && !/^\s/.test(p.text) ? ' ' : '') + p.text;
      else if (p.text.trim()) out.push({ x1: p.x, x2: p.x, y: p.y, size: p.size, text: p.text });
      else continue;
      if (p.text.trim()) out[out.length - 1].x2 = p.x + p.w;
      end = Math.max(end, p.x + p.w);
    }
    return out.filter((x) => x.text.trim());
  }).filter((r) => r.length);

  // The ruled band a line of text stands in.
  const band = (r: Part[]) => {
    const p = r[0];
    const x = (p.x1 + p.x2) / 2;
    const mid = p.y + p.size * 0.3;
    const over = edges.filter((e) => e.x1 <= x && e.x2 >= x && e.x2 - e.x1 > (p.x2 - p.x1) * 0.9);
    const top = over.filter((e) => e.y > mid).pop();
    const low = over.find((e) => e.y <= mid);
    return top && low && top.y - low.y < 120 ? `${Math.round(top.y / 2)}:${Math.round(low.y / 2)}` : '';
  };
  const out: string[][] = [];
  for (let i = 0; i < parts.length; ) {
    const b = band(parts[i]);
    let k = i + 1;
    while (b && k < parts.length && band(parts[k]) === b) k++;
    const group = parts.slice(i, k);
    const flat = group.flat();
    // Two or more cells side by side make a row; lines under each other between two tables are headings.
    if (b && (group.some((r) => r.length > 1))) out.push(cellsOf(flat));
    else for (const r of group) out.push(r.length > 1 ? cellsOf(r) : [r[0].text.trim()]);
    i = k;
  }
  return out;
}

function cellsOf(parts: Part[]): string[] {
  const cells: { x1: number; x2: number; parts: Part[] }[] = [];
  for (const p of [...parts].sort((a, b) => b.x2 - b.x1 - (a.x2 - a.x1))) {
    const c = cells.find((x) => p.x1 < x.x2 && p.x2 > x.x1);
    if (c) {
      c.parts.push(p);
      c.x1 = Math.min(c.x1, p.x1);
      c.x2 = Math.max(c.x2, p.x2);
    } else cells.push({ x1: p.x1, x2: p.x2, parts: [p] });
  }
  return cells.sort((a, b) => a.x1 - b.x1).map((c) => c.parts.sort((a, b) => b.y - a.y || a.x1 - b.x1).map((p) => p.text.trim()).join(' '));
}

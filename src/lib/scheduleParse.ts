/**
 * Reads the office's WhatsApp schedule messages (one or many pasted together) into plain data.
 * No AI and nothing leaves the server: it follows the fixed layout the coordinator uses
 * (greeting, course, (Sem-II), "Class Notification" / "Revised Timetable" / "Kindly Note", then Topic / Session / Date / Time lines).
 * Instructor names are read only to show them back; they are never stored.
 */

export type ParsedClass = {
  topic: string;
  session: string; // "05", or '' when the message has none
  date: string; // "2026-12-19" (Pakistan date)
  time: string; // "19:30"
  instructor: string;
};

export type ParsedMessage = {
  course: string; // "Diploma Islamic Studies"
  semester: number | null; // 2 for (Sem-II)
  kind: 'new' | 'revised' | 'cancelled' | 'postponed' | 'not_live' | 'note';
  classes: ParsedClass[];
  topic: string; // for notices: the subject named in the text ("Grammar")
  text: string; // the message without WhatsApp * and _ marks, for a notice
};

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };

/** WhatsApp bold / italic marks and odd spaces out; Arabic text stays. */
export function plain(s: string) {
  return s
    .replace(/[*_~]/g, '')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function semester(s: string): number | null {
  const m = /\(\s*sem(?:ester)?[\s-]*([ivx]+|\d{1,2})\s*\)/i.exec(s);
  if (!m) return null;
  const v = m[1].toLowerCase();
  return ROMAN[v] ?? (Number(v) || null);
}

/** A day as the office writes it, as YYYY-MM-DD, or ''. */
export const dateIn = (s: string) => date(s);
/** "6:00 PM" as 18:00, or ''. */
export const timeIn = (s: string) => time(s);

function date(s: string): string {
  // "(19-Dec-26)", "19-Dec-2026", "19 Dec 26"
  const m = /(\d{1,2})[\s-]+([A-Za-z]{3})[A-Za-z]*[\s-]+(\d{2,4})/.exec(s);
  if (!m) return '';
  const mon = MONTHS[m[2].toLowerCase()];
  if (!mon) return '';
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const d = Number(m[1]);
  if (d < 1 || d > 31) return '';
  return `${y}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function time(s: string): string {
  const m = /(\d{1,2})(?::(\d{2}))?\s*([AaPp])\.?\s*[Mm]/.exec(s);
  if (!m) return '';
  let h = Number(m[1]) % 12;
  if (m[3].toLowerCase() === 'p') h += 12;
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

const field = (block: string, name: string) => new RegExp(`^${name}\\s*:\\s*(.+)$`, 'im').exec(block)?.[1].trim() ?? '';

const NOT_LIVE = /not\s+be\s+held\s+live|will\s+be\s+recorded|uploaded|made\s+available\s+on/i;
// The office's rule: a cancelled class is off for this week (each subject meets once a week); a postponed one is held a day or two later.
const POSTPONED = /postpon\w*|re-?schedul\w*|(?:shifted|moved|delayed)\s+to/i;
export const CANCELLED = /cancel|will\s+not\s+(?:be\s+(?:held|conducted)|take\s+place)|\bno\s+class|off\s+today/i;

/** The course line: the first line after the greeting that is not a heading, a semester or empty. */
function course(lines: string[]): string {
  for (const l of lines) {
    if (!l || /السلام|السّلام|assalam/i.test(l)) continue;
    if (/^(?:team\s+)?al[\s-]?midrar(?:\s+institute)?\W*$/i.test(l)) continue; // the sender, not a course
    if (/^\(\s*sem/i.test(l)) continue;
    if (/notification|timetable|kindly note|^topic\s*:/i.test(l)) break;
    return l.replace(/^\(|\)$/g, '').trim();
  }
  return '';
}

/** One message. */
export function parseMessage(raw: string): ParsedMessage | null {
  const text = plain(raw);
  if (!text) return null;
  const lines = text.split('\n');
  const c = course(lines);
  const sem = semester(text);

  const isRevised = /revised\s+time\s*table|rescheduled/i.test(text);
  const isNotice = /kindly\s+note/i.test(text) && !/^\s*topic\s*:/im.test(text);
  const classes: ParsedClass[] = [];
  for (const part of text.split(/^(?=topic\s*:)/im).slice(1)) {
    const t = field(part, 'topic');
    if (!t) continue;
    classes.push({
      topic: t,
      session: /#?\s*(\d{1,3})/.exec(field(part, 'session'))?.[1]?.padStart(2, '0') ?? '',
      date: date(field(part, 'date')),
      time: time(field(part, 'time')),
      instructor: field(part, 'instructor').slice(0, 80),
    });
  }

  let kind: ParsedMessage['kind'] = isRevised ? 'revised' : 'new';
  let topic = '';
  if (isNotice || classes.length === 0) {
    kind = NOT_LIVE.test(text)
      ? 'not_live'
      : /postpon/i.test(text) || (POSTPONED.test(text) && (!CANCELLED.test(text) || postponedTo(text, '2026-01-01').day))
        ? 'postponed'
      : CANCELLED.test(text)
        ? 'cancelled'
        : 'note';
    // "today's scheduled Grammar Session" / "this week's Asma-wa-Sifaat class" / "Saturday's Reading Comprehension session"
    topic = /(?:today|tonight|tomorrow|week|(?:mon|tues|wednes|thurs|fri|satur|sun)day)[’'`]?s\s+(?:scheduled\s+)?([^.\n]{1,60}?)\s+(?:session|class|lecture)(?:e?s)?\b/i.exec(text)?.[1].trim() ?? '';
  }
  if (!c && classes.length === 0 && !topic) return null;
  return { course: c, semester: sem, kind, classes, topic, text: text.slice(0, 2000) };
}

/** Many messages pasted together: a new one starts at each greeting. */
export function parseSchedule(raw: string): ParsedMessage[] {
  const src = String(raw ?? '').slice(0, 40_000).replace(/\r\n?/g, '\n');
  const parts = src.split(/(?=^[\s*_]*(?:السّلام|السلام|assalam))/im).filter((p) => p.trim());
  return parts.map(parseMessage).filter((m): m is ParsedMessage => m !== null);
}

/** Words for loose matching: "Fiqh-us-Salah" ~ "fiqh Us Salah", "Diploam" ~ "Diploma". */
export function words(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .split(' ')
    .filter((w) => w && !['in', 'of', 'the', 'and', 'session', 'class'].includes(w));
}

function bigrams(s: string) {
  const t = ` ${s} `;
  const out = new Map<string, number>();
  for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1);
  return out;
}

/** 0..1, how alike two names are (letters close together count, so small spelling slips still match). */
export function similarity(a: string, b: string) {
  const x = words(a).join(' ');
  const y = words(b).join(' ');
  if (!x || !y) return 0;
  if (x === y) return 1;
  const A = bigrams(x);
  const B = bigrams(y);
  let both = 0;
  let total = 0;
  for (const [k, v] of A) {
    both += Math.min(v, B.get(k) ?? 0);
    total += v;
  }
  for (const v of B.values()) total += v;
  return (2 * both) / total;
}

/** The sentences of a notice that say a class is off (all of it, without the course and semester lines, when none does). */
export function offWords(text: string): string {
  const said = text.split(/[.!\n]+/).filter((s) => CANCELLED.test(s) || POSTPONED.test(s) || NOT_LIVE.test(s));
  if (said.length) return said.join('. ');
  return text.split('\n').slice(2).join('\n');
}

/**
 * The batch's own subjects that a text names, whatever words stand around them ("this week's Asma-wa-Sifaat class",
 * "the Hadith and Tafsir classes"). Each stretch of the text counts for its closest subject only.
 */
export function subjectsNamed<T extends { id: number; label: string }>(text: string, subjects: T[]): T[] {
  const w = words(text);
  const hits: { s: T; score: number; from: number; to: number }[] = [];
  for (const s of subjects) {
    const n = words(s.label).length;
    for (const size of new Set([n, n - 1])) {
      if (size < 1) continue;
      for (let i = 0; i + size <= w.length; i++) {
        const part = w.slice(i, i + size).join(' ');
        const score = part.length >= 4 ? similarity(part, s.label) : 0;
        if (score >= 0.8) hits.push({ s, score, from: i, to: i + size });
      }
    }
  }
  const out: typeof hits = [];
  for (const h of hits.sort((a, b) => b.score - a.score)) if (!out.some((o) => o.s.id === h.s.id || (h.from < o.to && o.from < h.to))) out.push(h);
  return out.sort((a, b) => a.from - b.from).map((h) => h.s);
}

const DAYS = ['sun', 'mon', 'tues', 'wednes', 'thurs', 'fri', 'satur'];

/**
 * Which days a notice is about. `today` is the Pakistan date. `day` = one named day; otherwise the coming week,
 * where only the first class counts unless the text says "classes".
 */
export function noticeDays(text: string, today: string): { from: string; to: string; day: boolean; many: boolean } {
  const plus = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const many = /\bclasses\b|\bsessions\b|\blectures\b/i.test(text);
  const one = (d: string) => ({ from: d, to: d, day: true, many });
  const d = date(text);
  if (d) return one(d);
  if (/\btomorrow/i.test(text)) return one(plus(1));
  if (/\b(today|tonight)/i.test(text)) return one(today);
  const now = new Date(`${today}T00:00:00Z`).getUTCDay();
  if (/\bnext\s+week/i.test(text)) return { from: plus(((8 - now) % 7) || 7), to: plus((((8 - now) % 7) || 7) + 6), day: false, many };
  const wd = DAYS.findIndex((x) => new RegExp(`\\b${x}day`, 'i').test(text));
  if (wd >= 0) return one(plus((wd - now + 7) % 7));
  return { from: today, to: plus(6), day: false, many };
}

/** The words before "postponed": they say which class it was, not when it will be. */
export const beforePostponed = (s: string) => s.slice(0, POSTPONED.exec(s)?.index ?? s.length);

/** The new day and time after "postponed": day '' or time '' when not said; `week` = the same day next week. */
export function postponedTo(text: string, today: string): { day: string; time: string; week: boolean } {
  const at = POSTPONED.exec(text);
  const s = at ? text.slice(at.index + at[0].length) : '';
  const plus = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const now = new Date(`${today}T00:00:00Z`).getUTCDay();
  const wd = DAYS.findIndex((x) => new RegExp(`\\b${x}day`, 'i').test(s));
  const day = date(s)
    || (/\bday\s+after\s+tomorrow|\bparson?\b/i.test(s) ? plus(2)
      : /\btomorrow|\bkal\b/i.test(s) ? plus(1)
      : wd >= 0 ? plus((wd - now + 7) % 7 || 7)
      : /\b(today|tonight)\b/i.test(s) ? today
      : '');
  return { day, time: time(s), week: !day && /\bnext\s+week/i.test(s) };
}

/** The semester written in a course or batch name: "Sem 02", "Semester II", "(Sem-II)". */
export function semesterIn(s: string): number | null {
  const m = /\bsem(?:ester)?[\s-]*0*([ivx]+|\d{1,2})\b/i.exec(s);
  if (!m) return null;
  const v = m[1].toLowerCase();
  return ROMAN[v] ?? (Number(v) || null);
}

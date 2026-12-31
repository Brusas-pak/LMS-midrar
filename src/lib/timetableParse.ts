/**
 * The office's weekly timetable, from lines of a document to classes. Pure functions: no file, no database.
 * A line is a list of cells: one cell for a heading, several for a table row.
 *
 *   Seerah / Monday to Thursday / Monday | Shaykh ... | | Pre-Islamic Era | 06:00pm
 *   (Friday) / Friday | Shaykh ... | (S-I) Usool-e-Fiqh | 07:30pm
 */
export type TimetableClass = {
  day: number; // 0 = Sunday
  time: string; // "19:30", Pakistan
  course: string; // the heading above it, '' when there is none
  semester: number | null;
  subject: string;
  teacher: string;
  ta: boolean; // a teacher assistant's class
  check: string; // what the reader is not sure of, for the admin
};

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY = '(?:(sun)|(mon)|(tue)s?|(wed)(?:nes)?|(thu)(?:rs?)?|(fri)|(sat)(?:ur)?)(?:day)?s?';
const dayAt = (m: RegExpMatchArray, from: number) => m.slice(from, from + 7).findIndex(Boolean);
const DAY_RE = new RegExp(`\\b${DAY}\\b`, 'gi');
const RANGE_RE = new RegExp(`\\b${DAY}\\s*(?:to|till|until|-|–|—)\\s*${DAY}\\b`, 'i');

/** "Monday to Thursday" -> [1, 2, 3, 4]; "Saturday & Sunday" -> [6, 0]; no day -> []. */
export function daysIn(s: string): number[] {
  const r = RANGE_RE.exec(s);
  if (r) {
    const from = dayAt(r, 1);
    const to = dayAt(r, 8);
    return Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, i) => (from + i) % 7);
  }
  return [...new Set([...s.matchAll(DAY_RE)].map((m) => dayAt(m, 1)))];
}

const withoutDays = (s: string) => s.replace(DAY_RE, ' ').replace(/\b(?:to|till|until|and)\b(?=\s*[)&,–—-]*\s*$)|^[\s(&,–—-]*(?:to|and)\b/gi, ' ').replace(/\(\s*[&,–—-]*\s*\)/g, ' ').replace(/^[\s:&,|–—-]+|[\s:&,|–—-]+$/g, '').replace(/\s+/g, ' ').trim();

const TIME_RE = /(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*(?:([ap])\.?\s*m\.?)?\s*(?:(?:-|–|—|to)\s*(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*(?:([ap])\.?\s*m\.?)?)?/gi;

/** The start time in a cell: "07:30pm", "7:30 - 8:30 PM", "3 pm", "19:30". `sure` is false when am or pm had to be guessed. */
export function timeOf(s: string): { time: string; sure: boolean; text: string } | null {
  for (const m of s.matchAll(TIME_RE)) {
    const half = (m[3] ?? m[6])?.toLowerCase();
    if (!half && m[2] === undefined) continue; // a plain number is no time
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h > 23 || min > 59 || (half && (h < 1 || h > 12))) continue;
    // "11:30 - 1:00 pm" starts in the morning.
    const flip = !m[3] && m[6] && m[4] && h % 12 > Number(m[4]) % 12;
    if (half) h = (h % 12) + ((half === 'p') !== Boolean(flip) ? 12 : 0);
    const sure = Boolean(half) || h > 12;
    if (!sure && h >= 1 && h < 12) h += 12;
    return { time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, sure, text: m[0] };
  }
  return null;
}

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8 };
const SEM_RE = /(^|[\s(])s(?:em(?:ester)?)?[\s.–-]*(viii|vii|vi|iv|v|i{1,3}|[1-8])(?=$|[\s),:])\)?/i;
const NTH_RE = /\b([1-8])\s*(?:st|nd|rd|th)\s*sem(?:ester)?s?\b/i;
function takeSemester(s: string): { semester: number | null; rest: string } {
  const n = NTH_RE.exec(s);
  if (n) return { semester: Number(n[1]), rest: s.replace(NTH_RE, ' ') };
  const m = SEM_RE.exec(s);
  if (!m) return { semester: null, rest: s };
  return { semester: ROMAN[m[2].toLowerCase()] ?? Number(m[2]), rest: `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`.replace(/\(\s*(?=\s)/, ' ') };
}

const TEACHER = /^(?:shaykh|sheikh|shaikh|sh\.|ustaa?dh?a?h?|ustaa?za?h?|mufti|maulana|moulana|molana|qari|hafiz|dr\.?|prof\.?|sir|miss|ms\.?|mrs\.?|mr\.?|sister|brother|t\.?a\.?\s)/i;
const TA = /\bt\s*\.?\s*a\b\.?\s*(?:class|session)|\bteachers?'?s?\s+assist/i;
const HEAD_WORD = /^(?:days?|dates?|teachers?|instructors?|sem(?:ester)?|subjects?|courses?|topics?|time(?:ings?|s)?|s\.?\s*no\.?|sr\.?\s*no\.?|#|class(?:es)?|name)$/i;
const TITLE = /\btime\s*-?\s*table\b|\bschedule\b/i;
const clean = (s: string) => String(s ?? '').replace(/[\u00a0\s]+/g, ' ').trim();
const bare = (s: string) => clean(s).replace(/^[\s,|:.–—-]+|[\s,|:–—-]+$/g, '').replace(/^\(([^()]*)\)$/, '$1').trim();

export function parseTimetable(lines: string[][]): TimetableClass[] {
  const out: TimetableClass[] = [];
  let course = '';
  let ta = false;
  let headSem: number | null = null;
  let headDays: number[] = [];
  let headTeacher = '';
  let lastDays: number[] = []; // of the row above: a day cell merged over several rows is written once
  let fresh = false; // a heading was read since the last class

  for (const raw of lines.slice(0, 3000)) {
    const cells = raw.map(clean).map((c) => c.slice(0, 200));
    const all = cells.filter(Boolean);
    if (!all.length) continue;
    const at = cells.findIndex((c) => timeOf(c));
    const inTable = cells.length > 1;

    if (at < 0 || (!inTable && !daysIn(cells[0]).length)) {
      // A heading: the course, its days, or the page's title.
      const text = all.join(' ');
      if (inTable && all.length > 1 && all.every((c) => HEAD_WORD.test(c.replace(/[()/]/g, ' ').trim()) || c.split(/[\s/]+/).every((w) => HEAD_WORD.test(w)))) continue;
      if (inTable && all.length > 1) continue; // a row without a time is no class
      if (text.length > 90) continue; // a sentence
      const days = daysIn(text);
      const name = bare(withoutDays(text));
      if (TITLE.test(name) && !TA.test(name)) {
        const rest = bare(name.replace(/\b(?:class(?:es)?|weekly|new|revised|updated)?\s*(?:time\s*-?\s*table|schedule)\b/gi, ' '));
        course = rest.length > 2 && !/^class(es)?$/i.test(rest) ? rest : '';
        ta = false;
        headTeacher = '';
        headSem = null;
        headDays = days;
      } else if (!name) {
        if (days.length) headDays = days;
      } else {
        const s = takeSemester(name);
        const rest = bare(s.rest);
        if (!rest || /^(?:for|the|classes|students?|\s)+$/i.test(rest)) headSem = s.semester; // "2nd Semester": the course above goes on
        else {
          // A list by teacher has the teacher as its heading.
          headTeacher = TEACHER.test(rest) && !TA.test(rest) ? rest : '';
          course = headTeacher ? '' : name;
          ta = TA.test(name) || (fresh && ta);
          headSem = s.semester;
        }
        headDays = days;
      }
      lastDays = [];
      fresh = true;
      continue;
    }

    const t = timeOf(cells[at])!;
    const left = cells.map((c, i) => (i === at ? c.replace(t.text, ' ') : c));
    const dayCell = left.findIndex((c) => daysIn(c).length > 0);
    const own = dayCell < 0 ? [] : daysIn(left[dayCell]);
    if (dayCell >= 0) left[dayCell] = withoutDays(left[dayCell]);
    let semester: number | null = null;
    const words = left
      .map((c) => {
        if (semester !== null) return bare(c);
        const s = takeSemester(c);
        semester = s.semester;
        return bare(s.semester === null ? c : s.rest);
      })
      .filter((c) => c && !/^\d{1,2}[.)]?$/.test(c));
    let ti = words.findIndex((c) => TEACHER.test(c));
    if (ti < 0 && words.length > 1 && !headTeacher) ti = 0; // the office writes the teacher first
    const teacher = ti < 0 ? headTeacher : words[ti];
    const subject = words.filter((_, i) => i !== ti).join(' ').replace(/(\w-)\s+(?=\w)/g, '$1').trim() || (ta ? '' : course);
    const days = own.length ? own : lastDays.length ? lastDays : headDays;
    if (own.length) lastDays = own;
    fresh = false;
    if (!subject && !teacher) continue;
    const check = !days.length
      ? 'No day is written: choose it.'
      : own.length && headDays.length && !own.every((d) => headDays.includes(d))
        ? `The heading says ${headDays.map((d) => DAY_NAMES[d]).join(', ')}, the row says ${own.map((d) => DAY_NAMES[d]).join(', ')}.`
        : t.sure ? '' : 'am or pm is not written: read as pm.';
    for (const day of days.length ? days : [1])
      out.push({ day, time: t.time, course: course.slice(0, 120), semester: semester ?? headSem, subject: subject.slice(0, 120), teacher: teacher.slice(0, 80), ta, check });
  }
  // The same line twice is one class.
  const seen = new Set<string>();
  return out.filter((c) => {
    const k = [c.day, c.time, c.course, c.semester, c.subject, c.ta].join('|').toLowerCase();
    return !seen.has(k) && !!seen.add(k);
  }).slice(0, 200);
}

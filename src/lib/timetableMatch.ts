/** Finds the batch and subject a line of the timetable means. Pure functions (no database). */
import { semesterIn, similarity, words } from './scheduleParse';
import type { TimetableClass } from './timetableParse';

export type MatchBatch = { id: number; qual: string; course: string; batch: string; status: string; start: string | null; end: string | null; subjects: { id: number; label: string }[]; /** The batch this course used last time. */ used: boolean };

const LEVEL: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
/** The number a name ends with: "Arabic-II" 2, "AQA 2.0" 2, "Zakat 360" none. */
function level(s: string): number | null {
  const m = /[\s.-](i{1,3}|iv|vi?|[1-9])(?:\.0)?\s*$/i.exec(s.trim());
  return m ? LEVEL[m[1].toLowerCase()] ?? Number(m[1]) : null;
}

/** 0 to 1: how surely two names mean the same, short forms included ("F.Salah", "AQA", "Aqeedah"). */
export function nameLike(said: string, name: string): number {
  if (!said.trim() || !name.trim()) return 0;
  const [a, b] = [level(said), level(name)];
  if (a !== null && b !== null && a !== b) return 0;
  const cut = (s: string) => s.replace(/[\s.-](i{1,3}|iv|vi?|[1-9])(?:\.0)?\s*$/i, '');
  const x = words(a === null ? said : cut(said));
  const y = words(b === null ? name : cut(name));
  let v = similarity(x.join(' '), y.join(' '));
  // Every word said begins a word of the name, in the same order.
  let k = 0;
  for (const w of y) if (k < x.length && w.startsWith(x[k])) k++;
  if (x.length && k === x.length) v = Math.max(v, 0.85);
  // The first letters of the name: "AQA" for "Applicative Quranic Arabic".
  if (x.length === 1 && x[0].length >= 3 && x[0] === y.map((w) => w[0]).join('')) v = Math.max(v, 0.95);
  // "AQA 2.0" is hardly plain "AQA"; "AQA-1" is.
  return Math.max(0, v - ((a === null) === (b === null) ? 0 : (a ?? b)! > 1 ? 0.3 : 0.08));
}

const plainCourse = (s: string) => s.replace(/\(?\b(?:new|old)\b\)?/gi, ' ').replace(/\(\s*[\d&-]+[^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();

export function matchClass(c: TimetableClass, batches: MatchBatch[], day: string): { batchId: number | null; subjectId: number | null } {
  const course = c.ta ? '' : plainCourse(c.course);
  let best: { batchId: number; subjectId: number; score: number } | null = null;
  // The newest batch of each course, for "(New)" and "(Old)".
  const newest = new Map<string, string>();
  for (const b of batches) if (b.status === 'published' && b.start && b.start > (newest.get(b.course) ?? '')) newest.set(b.course, b.start);
  for (const b of batches) {
    if (b.status === 'private') continue; // closed batches get no new classes unless the admin picks one
    const sem = semesterIn(`${b.course} ${b.batch}`);
    if (c.semester !== null && sem !== null && sem !== c.semester) continue;
    const inCourse = course ? Math.max(nameLike(course, b.course), nameLike(course, `${b.qual} ${b.course}`)) : 0;
    for (const s of b.subjects) {
      if (/orientation/i.test(s.label)) continue;
      let v = nameLike(c.subject, s.label);
      // A course with one subject is often written by its own name.
      if (b.subjects.length === 1) v = Math.max(v, nameLike(c.subject, b.course), v >= 0.4 ? inCourse : 0);
      if (v < 0.62 || (course && inCourse < 0.5 && v < 0.8)) continue;
      let score = 2 * v + inCourse;
      if (c.semester !== null) score += sem === c.semester ? 0.6 : -0.3;
      if (b.status === 'published') score += 0.2;
      if (b.used) score += 0.45;
      if ((!b.start || b.start <= day) && (!b.end || b.end >= day)) score += 0.3;
      if (/\bold\b/i.test(c.course)) score += b.start === newest.get(b.course) ? -0.6 : 0.3;
      if (b.start) score += Number(b.start.replace(/-/g, '')) / 1e10;
      if (!best || score > best.score) best = { batchId: b.id, subjectId: s.id, score };
    }
  }
  return best ? { batchId: best.batchId, subjectId: best.subjectId } : { batchId: null, subjectId: null };
}

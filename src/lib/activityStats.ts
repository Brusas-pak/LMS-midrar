/**
 * Batch activity report: who came to the live class, who watched its recording, who did neither.
 * Pure functions (no database), used by the report page in the browser and tested with jiti.
 *
 * Each class carries one letter per student, in the same order as the student list:
 *   B = live and recording, L = live only, R = recording only, N = nothing, x = not in the batch yet (not counted).
 */
export type Mark = 'B' | 'L' | 'R' | 'N' | 'x';
export type RStudent = { id: number; name: string; email: string; phone: string };
export type RSession = { id: number; subjectId: number; subject: string; title: string; at: string; minutes: number; hasRec: boolean; marks: string };

export const MARK_LABEL: Record<Exclude<Mark, 'x'>, string> = {
  B: 'Live + recording',
  L: 'Live only',
  R: 'Recording only',
  N: 'No activity',
};
export const MARK_COLOR: Record<Exclude<Mark, 'x'>, string> = { B: '#0f766e', L: '#22c55e', R: '#f59e0b', N: '#e11d48' };
export const MARKS = ['B', 'L', 'R', 'N'] as const;

export type Counts = { B: number; L: number; R: number; N: number; total: number };
const zero = (): Counts => ({ B: 0, L: 0, R: 0, N: 0, total: 0 });

function add(c: Counts, m: string) {
  if (m === 'B' || m === 'L' || m === 'R' || m === 'N') {
    c[m]++;
    c.total++;
  }
}

/** Live (in class) = B + L; came at all = B + L + R. */
export const livePct = (c: Counts) => (c.total ? Math.round(((c.B + c.L) / c.total) * 100) : 0);
export const engagedPct = (c: Counts) => (c.total ? Math.round(((c.B + c.L + c.R) / c.total) * 100) : 0);

/** Pakistan date of an ISO time, "2026-12-21". */
export const pkDate = (iso: string) => new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 10);

export type Period = 'week' | 'month' | 'all' | 'custom';

/** The dates a period covers (Pakistan dates, inclusive). Week = Monday to Sunday of this week; month = this month. */
export function periodRange(p: Period, today: string, from = '', to = ''): { from: string; to: string } {
  if (p === 'all') return { from: '0000-01-01', to: '9999-12-31' };
  if (p === 'custom') return { from: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : '0000-01-01', to: /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : '9999-12-31' };
  const d = new Date(`${today}T00:00:00Z`);
  if (p === 'month') {
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    return { from: `${today.slice(0, 8)}01`, to: end.toISOString().slice(0, 10) };
  }
  const back = (d.getUTCDay() + 6) % 7; // days since Monday
  const mon = new Date(d.getTime() - back * 86400_000);
  const sun = new Date(mon.getTime() + 6 * 86400_000);
  return { from: mon.toISOString().slice(0, 10), to: sun.toISOString().slice(0, 10) };
}

export function filterSessions(all: RSession[], range: { from: string; to: string }, subjectId: number | null) {
  return all.filter((s) => {
    const d = pkDate(s.at);
    return d >= range.from && d <= range.to && (subjectId === null || s.subjectId === subjectId);
  });
}

export function totals(sessions: RSession[]): Counts {
  const c = zero();
  for (const s of sessions) for (const m of s.marks) add(c, m);
  return c;
}

export function sessionCounts(s: RSession): Counts {
  const c = zero();
  for (const m of s.marks) add(c, m);
  return c;
}

export function bySubject(sessions: RSession[]) {
  const map = new Map<number, { subject: string; sessions: number; counts: Counts }>();
  for (const s of sessions) {
    const row = map.get(s.subjectId) ?? { subject: s.subject, sessions: 0, counts: zero() };
    row.sessions++;
    for (const m of s.marks) add(row.counts, m);
    map.set(s.subjectId, row);
  }
  return [...map.values()];
}

/** Monday of the week a date falls in. */
export function weekOf(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400_000).toISOString().slice(0, 10);
}

export function byWeek(sessions: RSession[]) {
  const map = new Map<string, { week: string; sessions: number; counts: Counts }>();
  for (const s of sessions) {
    const w = weekOf(pkDate(s.at));
    const row = map.get(w) ?? { week: w, sessions: 0, counts: zero() };
    row.sessions++;
    for (const m of s.marks) add(row.counts, m);
    map.set(w, row);
  }
  return [...map.values()].sort((a, b) => a.week.localeCompare(b.week));
}

export type StudentRow = RStudent & Counts & { live: number; rec: number; engaged: number; pct: number; lastSeen: string };

export function byStudent(students: RStudent[], sessions: RSession[]): StudentRow[] {
  return students.map((st, i) => {
    const c = zero();
    let lastSeen = '';
    for (const s of sessions) {
      const m = s.marks[i] ?? 'x';
      add(c, m);
      if ((m === 'B' || m === 'L' || m === 'R') && s.at > lastSeen) lastSeen = s.at;
    }
    const live = c.B + c.L;
    const rec = c.B + c.R;
    const engaged = c.B + c.L + c.R;
    return { ...st, ...c, live, rec, engaged, pct: c.total ? Math.round((engaged / c.total) * 100) : 0, lastSeen };
  });
}

/** Students who joined (live or recording) at most `threshold` of their classes in the period. */
export function atRisk(rows: StudentRow[], threshold: number) {
  return rows.filter((r) => r.total > 0 && r.engaged <= threshold).sort((a, b) => a.engaged - b.engaged || a.name.localeCompare(b.name));
}

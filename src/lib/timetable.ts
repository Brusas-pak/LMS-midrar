import 'server-only';

import { audit, query, queryOne } from '@/lib/db';
import { allBatches, batchMemory, classTitle, courseKey, subjectsOfBatches, todayPk, withLeads, type Option, type PlanRow } from '@/lib/scheduleCore';
import { matchClass, type MatchBatch } from '@/lib/timetableMatch';
import type { TimetableClass } from '@/lib/timetableParse';

/** One class of the saved timetable, with the batch and subject it goes to. */
export type TimetableRow = TimetableClass & { batchId: number | null; subjectId: number | null };
export type SavedTimetable = { id: number; name: string; at: string; rows: TimetableRow[] };

export async function savedTimetable(): Promise<SavedTimetable | null> {
  const t = await queryOne<{ id: string; name: string; classes: TimetableRow[]; created_at: Date | string }>('SELECT id, name, classes, created_at FROM timetables WHERE NOT archived ORDER BY id DESC LIMIT 1');
  return t && Array.isArray(t.classes) ? { id: Number(t.id), name: t.name, at: new Date(t.created_at).toISOString(), rows: t.classes } : null;
}

const text = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const idOf = (v: unknown) => (v !== null && Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** Rows as they come from a browser: only what a timetable may hold, in the right shape. */
export function cleanRows(input: unknown): TimetableRow[] | null {
  if (!Array.isArray(input) || input.length > 200) return null;
  const out: TimetableRow[] = [];
  for (const r of input) {
    const day = Number(r?.day);
    const time = String(r?.time ?? '');
    if (!Number.isInteger(day) || day < 0 || day > 6 || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    const sem = Number(r.semester);
    out.push({ day, time, course: text(r.course, 120), semester: Number.isInteger(sem) && sem >= 1 && sem <= 12 ? sem : null, subject: text(r.subject, 120), teacher: text(r.teacher, 80), ta: r.ta === true, check: text(r.check, 200), batchId: idOf(r.batchId), subjectId: idOf(r.subjectId) });
  }
  return out.sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7) || a.time.localeCompare(b.time));
}

async function matchBatches(): Promise<MatchBatch[]> {
  const [batches, mem] = await Promise.all([allBatches(), batchMemory()]);
  const subs = await subjectsOfBatches(batches.map((b) => Number(b.id)));
  return batches.map((b) => ({ id: Number(b.id), qual: b.qual, course: b.course, batch: b.batch, status: b.status, start: b.start_date, end: b.end_date, subjects: subs[String(b.id)] ?? [], used: mem[courseKey(b.course)] === Number(b.id) }));
}

/** Finds the batch and subject of each class read from a file. */
export async function matchAll(rows: TimetableRow[]): Promise<TimetableRow[]> {
  const batches = await matchBatches();
  const today = todayPk();
  return rows.map((r) => ({ ...r, ...matchClass(r, batches, today) }));
}

export async function saveTimetable(adminId: number, name: string, rows: TimetableRow[]): Promise<{ ok: boolean; error?: string }> {
  // Every subject must be in its batch, and both must be in use.
  const subs = await subjectsOfBatches([...new Set(rows.flatMap((r) => (r.batchId ? [r.batchId] : [])))]);
  const good = rows.map((r) => {
    const fits = r.batchId !== null && r.subjectId !== null && subs[String(r.batchId)]?.some((s) => s.id === r.subjectId);
    return { ...r, check: '', subjectId: fits ? r.subjectId : null };
  });
  // The one before stays in the table as history.
  const t = await queryOne<{ id: string }>(
    `WITH old AS (UPDATE timetables SET archived = true WHERE NOT archived)
     INSERT INTO timetables (name, classes, created_by) VALUES ($1, $2::text::jsonb, $3) RETURNING id`,
    [text(name, 150) || 'Timetable', JSON.stringify(good), adminId]
  );
  await audit(adminId, 'create', 'timetable', Number(t!.id), { classes: good.length });
  return { ok: true };
}

export async function stopTimetable(adminId: number) {
  const t = await query<{ id: string }>('UPDATE timetables SET archived = true WHERE NOT archived RETURNING id');
  for (const x of t) await audit(adminId, 'update', 'timetable', Number(x.id), { archived: true });
}

/**
 * When the WhatsApp assistant asks (Pakistan hours, 0 = it does not): `eve` the evening before, about the next day;
 * `day` on the day itself, about its classes that are not made yet.
 */
export type AskHours = { eve: number; day: number };
export async function askHours(): Promise<AskHours> {
  const v = (await queryOne<{ value: { askHour?: number; dayHour?: number } }>("SELECT value FROM app_settings WHERE key = 'timetable'"))?.value;
  return { eve: v?.askHour === undefined ? 18 : Number(v.askHour) || 0, day: v?.dayHour === undefined ? 8 : Number(v.dayHour) || 0 };
}
export async function setAskHour(adminId: number, which: keyof AskHours, hour: number) {
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('timetable', $1::text::jsonb, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = app_settings.value || EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify(which === 'day' ? { dayHour: hour } : { askHour: hour }), adminId]
  );
  await audit(adminId, 'update', 'setting', null, { timetable: which === 'day' ? 'ask hour, same day' : 'ask hour, day before', hour });
}

const plus = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const day3 = (d: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00Z`));
const TA_TITLE = /\bt\.?\s*a\b/i;

export type DayPlan = { date: string; /** Classes to make; one that needs a look is not ticked and says why. */ rows: PlanRow[]; /** Classes of the timetable that are there already. */ made: { subject: string; batch: string; when: string }[] };

/** The title of the next class of a subject: "Session #07 (01 Jan 27)". */
export async function nextTitle(subjectId: number | null, date: string, ta: boolean, topic: string) {
  if (ta) return classTitle('', date, 'T.A. class');
  const n = subjectId ? (await sessionNumbers([subjectId])).get(subjectId) ?? 0 : 0;
  return subjectId ? classTitle(String(n + 1).padStart(2, '0'), date, topic) : classTitle('', date, topic || 'Class');
}

/** The highest "Session #" there is in each subject, recordings included. */
async function sessionNumbers(subjectIds: number[]) {
  const rows = await query<{ subject_id: string; n: number }>(
    `SELECT x.subject_id, max((substring(a.title from '(?i)session\\s*#?\\s*(\\d{1,3})'))::int) AS n
       FROM activities a JOIN sections x ON x.id = a.section_id AND NOT x.archived
      WHERE x.subject_id = ANY($1::bigint[]) AND NOT a.archived AND a.title ~* 'session\\s*#?\\s*\\d' GROUP BY x.subject_id`,
    [subjectIds]
  );
  return new Map(rows.map((r) => [Number(r.subject_id), Number(r.n) || 0]));
}

/** What the timetable says for one day, against what is there already. Changes nothing. null = no timetable is saved. */
export async function dayPlan(date: string): Promise<DayPlan | null> {
  const t = await savedTimetable();
  if (!t) return null;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const today = t.rows.filter((r) => r.day === weekday);
  const handled = (await queryOne<{ value: Record<string, string> }>("SELECT value FROM app_settings WHERE key = 'timetable_done'"))?.value ?? {};
  if (!today.length) return { date, rows: [], made: [] };
  const monday = plus(date, -((weekday + 6) % 7));
  const ids = [...new Set(today.flatMap((r) => (r.subjectId ? [r.subjectId] : [])))];
  const [batches, lives, numbers, rec] = await Promise.all([
    allBatches(),
    query<{ subject_id: string; title: string; local: string; off: boolean }>(
      `SELECT x.subject_id, a.title, to_char(l.start_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD"T"HH24:MI') AS local, (a.archived OR l.zoom_deleted) AS off
         FROM live_classes l JOIN activities a ON a.id = l.activity_id JOIN sections x ON x.id = a.section_id
        WHERE x.subject_id = ANY($1::bigint[]) AND l.start_at >= ($2 || ' 00:00+05')::timestamptz AND l.start_at < ($3 || ' 00:00+05')::timestamptz`,
      [ids, monday, plus(monday, 7)]
    ),
    sessionNumbers(ids),
    queryOne<{ value: { autoAdd?: boolean } }>("SELECT value FROM app_settings WHERE key = 'recordings'"),
  ]);
  const subs = await subjectsOfBatches([...new Set(today.flatMap((r) => (r.batchId ? [r.batchId] : [])))]);
  const autoAdd = Boolean(rec?.value?.autoAdd);
  const out: DayPlan = { date, rows: [], made: [] };
  const taken = new Set<unknown>();
  today.forEach((r, i) => {
    const b = r.batchId ? batches.find((x) => Number(x.id) === r.batchId) : undefined;
    const s = b && r.subjectId ? subs[String(r.batchId)]?.find((x) => x.id === r.subjectId) : undefined;
    const name = b ? `${b.course} · ${b.batch}` : '';
    const when = `${date}T${r.time}`;
    const topic = s?.label ?? r.subject;
    const own = s ? lives.filter((l) => Number(l.subject_id) === s.id && TA_TITLE.test(l.title) === r.ta) : [];
    // There already: at this time, or that day at a time no other line of the timetable has.
    const there =
      own.find((l) => !l.off && !taken.has(l) && l.local === when) ??
      own.find((l) => !l.off && !taken.has(l) && l.local.startsWith(date) && !today.some((o) => o !== r && o.subjectId === r.subjectId && o.ta === r.ta && l.local.endsWith(o.time)));
    if (there) {
      taken.add(there);
      out.made.push({ subject: topic, batch: name, when: there.local });
      return;
    }
    const others = own.filter((l) => !l.off && !l.local.startsWith(date));
    const perWeek = t.rows.filter((o) => o.subjectId === r.subjectId && o.ta === r.ta).length;
    // Known by timetable, place and date, so a class made with a change is not proposed a second time.
    const key = `t${t.id}-${i}-${date.slice(5, 7)}${date.slice(8)}`;
    const note = handled[key] === 'made' ? 'Made already, with a change.'
      : handled[key] === 'left' ? 'Left out for this day.'
      : !b ? 'Batch not found: pick it.'
      : !s ? 'Subject not found: pick it.'
      : Date.parse(`${when}:00+05:00`) < Date.now() ? 'That time has already passed.'
      : own.some((l) => l.off && l.local === when) ? 'This class was made and then cancelled.'
      : b.start_date && b.start_date > date ? `The batch starts on ${day3(b.start_date)}.`
      : b.end_date && b.end_date < date ? `The batch ended on ${day3(b.end_date)}.`
      : others.length >= perWeek ? `This week's class is already there: ${day3(others[0].local.slice(0, 10))}.`
      : '';
    let title = classTitle('', date, topic || 'Class');
    if (r.ta) title = classTitle('', date, 'T.A. class');
    else if (s) {
      const n = (numbers.get(s.id) ?? 0) + 1;
      numbers.set(s.id, n);
      title = classTitle(String(n).padStart(2, '0'), date, topic);
    }
    out.rows.push({
      key, action: 'create', on: !note, heading: [r.ta ? 'T.A. class' : r.course, r.semester ? `Sem-${r.semester}` : ''].filter(Boolean).join(' · ') || 'From the timetable',
      topic, instructor: r.teacher, batchId: b ? r.batchId : null, batchLabel: name, subjectId: s ? s.id : null, msgKind: 'new', existingId: null, existingLabel: '',
      title, when, minutes: 120, record: autoAdd, autoAdd, account: null, notify: true, notice: '', note, tt: true,
    });
  });
  out.rows = await withLeads(out.rows);
  return out;
}

/** The same subject in another batch, for "line 3 batch 27 mein": the batch number, and the course when it is named. */
export async function toBatch(row: PlanRow, batchNo: number, semester: number | null): Promise<PlanRow | null> {
  const all = await matchBatches();
  const now = all.find((b) => b.id === row.batchId);
  const pool = all.filter((b) => new RegExp(`(?:#|batch[\\s-]*)0*${batchNo}\\b`, 'i').test(b.batch) && (!now || b.course === now.course)).map((b) => ({ ...b, status: 'published' }));
  const sem = semester ?? (/semester/i.test(now?.batch ?? '') ? Number(/Sem-(\d)/.exec(row.heading)?.[1]) || null : null);
  const hit = matchClass({ day: 0, time: '', course: now?.course ?? '', semester: sem, subject: row.topic, teacher: '', ta: false, check: '' }, pool, row.when.slice(0, 10));
  const b = pool.find((x) => x.id === hit.batchId);
  const s = b?.subjects.find((x) => x.id === hit.subjectId);
  if (!b || !s) return null;
  return { ...row, on: true, batchId: b.id, batchLabel: `${b.course} · ${b.batch}`, subjectId: s.id, topic: s.label, note: '', title: await nextTitle(s.id, row.when.slice(0, 10), TA_TITLE.test(row.title), s.label) };
}

/** The choices for the two pickers of a line. */
export async function pickers(rows: { batchId: number | null }[]): Promise<{ batches: Option[]; subjects: Record<string, Option[]>; accounts: Option[] }> {
  const [batches, subjects, accounts] = await Promise.all([
    allBatches(),
    subjectsOfBatches([...new Set(rows.flatMap((r) => (r.batchId ? [r.batchId] : [])))]),
    query<{ id: string; label: string }>('SELECT id, label FROM zoom_accounts WHERE active ORDER BY id'),
  ]);
  return { batches: batches.map((b) => ({ id: Number(b.id), label: b.label })), subjects, accounts: accounts.map((a) => ({ id: Number(a.id), label: a.label })) };
}

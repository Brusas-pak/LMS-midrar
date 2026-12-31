import 'server-only';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { beforePostponed, noticeDays, offWords, postponedTo, parseSchedule, semesterIn, similarity, subjectsNamed, type ParsedMessage } from '@/lib/scheduleParse';
import { changeLive, createLive, removeActivity } from '@/lib/liveCore';
import { offNote, noticeFor, offText, shortNote, KIND_LABEL, whenText, type NoticeKind, type OffHow } from '@/lib/noticeText';
import { recordRun } from '@/lib/scheduleLog';
import { newWhen, parseOrder, pickClasses, retitle } from '@/lib/agentCommands';
import { pkTime } from '@/lib/scheduleToday';
import { splitInvites } from '@/lib/openMeeting';
import { dropOpen, openOrder, saveOpen } from '@/lib/announcements';

export type Option = { id: number; label: string };

/** One proposed step. Nothing happens until the admin confirms; the server checks every row again then. */
export type PlanRow = {
  key: string;
  /** open / openoff: a Zoom invitation or a notice for every student, no batch (lib/announcements). */
  action: 'create' | 'update' | 'cancel' | 'notice' | 'open' | 'openoff';
  on: boolean; // ticked by default
  heading: string; // "Diploma Islamic Studies · Sem-II"
  topic: string;
  instructor: string;
  batchId: number | null;
  batchLabel: string; // "Diploma Arabic Language · Batch #14", for words like "batch 14"
  subjectId: number | null;
  msgKind: ParsedMessage['kind'];
  existingId: number | null; // the live class to change or cancel
  existingLabel: string;
  title: string;
  when: string; // "2026-12-19T19:30" Pakistan time
  minutes: number;
  record: boolean;
  autoAdd: boolean;
  account: number | null;
  notify: boolean; // tell the batch's students with a short reminder
  notice: string; // the admin's own words for that reminder ('' = the short automatic text)
  note: string; // why this row looks like this
  link?: string; // open: the Zoom join link ('' = only a notice)
  tt?: boolean; // proposed from the timetable
  lead?: number; // for show: how many minutes before the class the Zoom link (and Join) opens
};

/** A coming class, for "Which class?" on a cancel or notice line. */
export type ClassOption = { id: number; batchId: number; subjectId: number; subject: string; label: string; when: string };

export type Preview =
  | { ok: true; rows: PlanRow[]; batches: Option[]; subjects: Record<string, Option[]>; accounts: Option[]; classes: ClassOption[] }
  | { ok: false; error: string };

export type BatchRow = { id: string; label: string; qual: string; course: string; batch: string; status: string; start_date: string | null; end_date: string | null };

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Session #04 (19 Dec 26)", the way the office names classes. */
export function classTitle(session: string, date: string, topic: string) {
  const [y, m, d] = date.split('-').map(Number);
  const day = `${String(d).padStart(2, '0')} ${MONTH[m - 1]} ${String(y).slice(2)}`;
  return session ? `Session #${session} (${day})` : `${topic} (${day})`.slice(0, 150);
}

export function todayPk() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
}

export async function allBatches() {
  return query<BatchRow>(
    `SELECT b.id, q.title || ' · ' || c.title || ' · ' || b.title AS label, q.title AS qual, c.title AS course, b.title AS batch,
            b.status, b.start_date::text, b.end_date::text
       FROM batches b
       JOIN courses c ON c.id = b.course_id AND NOT c.archived
       JOIN qualifications q ON q.id = c.qualification_id AND NOT q.archived
      WHERE NOT b.archived
      ORDER BY q.sort, c.sort, b.sort, b.id`
  );
}

/**
 * The batch a message is about. First the name must match best (a close name never loses to a running batch of
 * another course); among the closest names, the same semester, a published batch running on that date, newest first.
 */
/** The batch the office last used for each course (the running one), so a message without a batch number finds it. */
type Memory = Record<string, number>;
export const courseKey = (s: string) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 120);

export async function batchMemory(): Promise<Memory> {
  return (await queryOne<{ value: Memory }>("SELECT value FROM app_settings WHERE key = 'schedule_batches'"))?.value ?? {};
}

async function rememberBatches(adminId: number, ids: number[]) {
  if (!ids.length) return;
  const rows = await query<{ id: string; course: string }>(
    'SELECT b.id, c.title AS course FROM batches b JOIN courses c ON c.id = b.course_id WHERE b.id = ANY($1::bigint[])',
    [ids]
  );
  const mem = await batchMemory();
  for (const r of rows) mem[courseKey(r.course)] = Number(r.id);
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('schedule_batches', $1::text::jsonb, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify(Object.fromEntries(Object.entries(mem).slice(-300))), adminId]
  );
}

function pickBatch(batches: BatchRow[], m: ParsedMessage, date: string, mem: Memory = {}): number | null {
  if (!m.course) return null;
  // The course name decides; the programme name only helps (a programme holds other courses too).
  const sims = batches.map((b) => Math.max(similarity(m.course, b.course), similarity(m.course, `${b.qual} ${b.course}`)));
  const top = Math.max(0, ...sims);
  if (top < 0.6) return null;
  let best: { id: number; score: number } | null = null;
  batches.forEach((b, i) => {
    if (sims[i] < top - 0.08) return;
    let score = sims[i];
    const sem = semesterIn(`${b.course} ${b.batch}`);
    if (m.semester !== null && sem !== null) score += sem === m.semester ? 0.6 : -1;
    if (m.semester !== null && sem === null) score -= 0.2;
    if (b.status === 'published') score += 0.2;
    // The batch used last time for this course: still running, so it wins unless the message names another semester.
    if (mem[courseKey(b.course)] === Number(b.id) && (!b.end_date || b.end_date >= date)) score += 0.45;
    if (b.start_date && b.start_date <= date && (!b.end_date || b.end_date >= date)) score += 0.3;
    if (b.start_date && b.start_date > date) score -= 0.3;
    if (b.start_date) score += Number(b.start_date.replace(/-/g, '')) / 1e11; // newest wins a tie
    if (!best || score > best.score) best = { id: Number(b.id), score };
  });
  const found = best as { id: number; score: number } | null;
  return found && found.score > 0 ? found.id : null;
}

/** The office's words as a notice: greetings, sign-off and a line with only the institute's name left out. */
export const wholeNote = (text: string) => offNote(text.split('\n').filter((l) => !/^[\s*_~]*al[\s-]?midrar(\s+institute)?[\s*_~:]*$/i.test(l)).join('\n')) || text.replace(/\s+/g, ' ').trim().slice(0, 600);

/** A message that names Midrar but holds no schedule is a notice for students: a line that waits for whom to tell. */
export function officeNote(text: string): PlanRow | null {
  if (!/midrar|مدرار/i.test(text) || text.trim().length < 40) return null;
  const notice = wholeNote(text);
  if (notice.length < 10) return null;
  return {
    key: 'w0', action: 'notice', on: false, heading: 'Al Midrar', topic: 'Notice', instructor: '', batchId: null, batchLabel: '', subjectId: null, msgKind: 'note', existingId: null, existingLabel: '',
    title: '', when: '', minutes: 60, record: false, autoAdd: false, account: null, notify: true, notice, note: 'No class found in it: pick whom this notice is for.',
  };
}

/** The batch meant by a few words from the office ("Seerah 360", "Diploma Arabic sem 2"). */
export async function batchNamed(text: string): Promise<{ id: number; label: string } | null> {
  const [batches, mem] = await Promise.all([allBatches(), batchMemory()]);
  const id = pickBatch(batches, { course: text.replace(/\b(ki|ka|ke|ko|wale|wali|walon|students?|batch|sirf|only)\b/gi, ' ').trim(), semester: semesterIn(text), kind: 'note', classes: [], topic: '', text }, todayPk(), mem);
  const b = batches.find((x) => Number(x.id) === id);
  return b ? { id: Number(b.id), label: `${b.course} · ${b.batch}` } : null;
}

export async function subjectsOfBatches(ids: number[]) {
  if (!ids.length) return {} as Record<string, Option[]>;
  const rows = await query<{ id: string; batch_id: string; title: string }>(
    'SELECT id, batch_id, title FROM subjects WHERE batch_id = ANY($1::bigint[]) AND NOT archived ORDER BY sort, id',
    [ids]
  );
  const out: Record<string, Option[]> = {};
  for (const r of rows) (out[String(r.batch_id)] ??= []).push({ id: Number(r.id), label: r.title });
  return out;
}

function pickSubject(subjects: Option[] | undefined, topic: string) {
  if (!subjects?.length) return null;
  let best = subjects[0];
  let score = -1;
  for (const s of subjects) {
    const v = similarity(topic, s.label);
    if (v > score) {
      score = v;
      best = s;
    }
  }
  // A one-subject course (the topic is the course name) takes its only subject.
  return score >= 0.5 || subjects.length === 1 ? best.id : null;
}

type LiveRow = { id: string; title: string; start_at: Date | string; duration_min: number; subject_id: string };

async function liveOfSubject(subjectId: number) {
  return query<LiveRow>(
    `SELECT a.id, a.title, l.start_at, l.duration_min, x.subject_id
       FROM activities a JOIN live_classes l ON l.activity_id = a.id
       JOIN sections x ON x.id = a.section_id AND NOT x.archived
      WHERE x.subject_id = $1 AND a.kind = 'live' AND NOT a.archived AND NOT l.zoom_deleted
      ORDER BY l.start_at DESC LIMIT 60`,
    [subjectId]
  );
}

function pkParts(d: Date | string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(d))
      .map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, local: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` };
}

const label = (l: LiveRow) =>
  `${l.title} · ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(l.start_at))}`;

/** Upcoming live classes (and those that started in the last 3 hours) that an order can be about. */
export async function upcomingClasses() {
  const rows = await query<{ id: string; title: string; start_at: Date | string; duration_min: number; subject_id: string; subject: string; batch_id: string; batch: string; course: string }>(
    `SELECT a.id, a.title, l.start_at, l.duration_min, s.id AS subject_id, s.title AS subject, b.id AS batch_id, b.title AS batch, c.title AS course
       FROM live_classes l
       JOIN activities a ON a.id = l.activity_id AND NOT a.archived AND a.kind = 'live'
       JOIN sections x ON x.id = a.section_id AND NOT x.archived
       JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
       JOIN batches b ON b.id = s.batch_id AND NOT b.archived
       JOIN courses c ON c.id = b.course_id
      WHERE NOT l.zoom_deleted AND l.start_at > now() - interval '3 hours' AND l.start_at < now() + interval '30 days'
      ORDER BY l.start_at LIMIT 300`
  );
  const local = (d: Date | string) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date(d))
        .map((x) => [x.type, x.value])
    );
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  };
  return rows.map((r) => ({ ...r, when: local(r.start_at), text: `${r.subject} ${r.course} ${r.batch} ${r.title}` }));
}

type Upcoming = Awaited<ReturnType<typeof upcomingClasses>>[number];

const classOptions = (list: Upcoming[]): ClassOption[] =>
  list.map((x) => ({ id: Number(x.id), batchId: Number(x.batch_id), subjectId: Number(x.subject_id), subject: x.subject, when: x.when, label: `${x.subject} · ${whenText(x.when, '')}` }));

/**
 * The office's note that a class is off ("this week's Asma-wa-Sifaat class has been cancelled"): the coming classes it means.
 * Subjects are looked for in the batch's own list. When the words do not settle it, the lines come unticked for the admin to choose.
 */
function offRows(m: ParsedMessage, batchId: number, subs: Option[], list: Upcoming[]): PlanRow[] {
  const said = offWords(m.text);
  const days = noticeDays(m.kind === 'postponed' ? beforePostponed(said) : said, todayPk());
  const near = list.filter((x) => Number(x.batch_id) === batchId && x.when.slice(0, 10) >= days.from && x.when.slice(0, 10) <= days.to);
  const named = subjectsNamed(m.topic, subs).length ? subjectsNamed(m.topic, subs) : subjectsNamed(said, subs);
  let hits: Upcoming[] = [];
  let sure = true;
  if (named.length) {
    for (const s of named) {
      const of = near.filter((x) => Number(x.subject_id) === s.id);
      hits.push(...(days.day || days.many ? of : of.slice(0, 1)));
    }
  } else if (!m.topic) {
    // No subject at all: the classes of that day (the next day with a class when no day is named).
    hits = near.filter((x) => x.when.slice(0, 10) === near[0].when.slice(0, 10));
    sure = hits.length === 1 || days.many;
  }
  if (m.kind === 'postponed') {
    // Held on another day, not dropped: the same class moves, so its link and recordings stay one.
    const to = postponedTo(m.text, todayPk());
    return hits.map((x) => {
      const old = x.when.slice(0, 10);
      const day = to.day || (to.week ? new Date(Date.parse(`${old}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10) : old);
      const when = `${day}T${to.time || x.when.slice(11)}`;
      const known = when !== x.when;
      return {
        ...orderRow(x, 'move', when, {
          on: sure && known,
          notify: true,
          note: !known ? 'Postponed, but the message gives no new day: set the new day and time.' : !sure ? 'Which class is it? Tick the right one.' : 'Postponed: the class moves to the new time.',
        }),
        msgKind: m.kind,
      };
    });
  }
  return hits.map((x) => ({
    ...orderRow(x, 'cancel', x.when, {
      on: sure,
      notify: true,
      note: !sure
        ? 'Which class is it? Tick the right one.'
        : m.kind === 'not_live'
          ? 'Not live: the Zoom class is removed; the recording comes later.'
          : 'Cancelled: the Zoom class is removed.',
    }),
    msgKind: m.kind,
  }));
}

/** The step that moves or cancels one class that exists. */
export function orderRow(x: Upcoming, verb: 'move' | 'cancel', when: string, o: { on: boolean; notify: boolean; note?: string }): PlanRow {
  const name = `${x.course} · ${x.batch}`;
  return {
    key: `c${x.id}`, action: verb === 'move' ? 'update' : 'cancel', on: o.on, heading: name, topic: x.subject, instructor: '',
    batchId: Number(x.batch_id), batchLabel: name, subjectId: Number(x.subject_id), msgKind: verb === 'move' ? 'revised' : 'cancelled',
    existingId: Number(x.id), existingLabel: `${x.when.slice(8, 10)}/${x.when.slice(5, 7)} ${pkTime(x.start_at)}`,
    title: verb === 'move' ? retitle(x.title, when) : x.title, when, minutes: Number(x.duration_min) || 60,
    record: false, autoAdd: false, account: null, notify: o.notify, notice: '', note: o.note ?? '',
  };
}

/** One class opened in the editor, to change its time. */
export async function classRow(id: number): Promise<PlanRow | null> {
  const x = (await upcomingClasses()).find((r) => Number(r.id) === id);
  return x ? orderRow(x, 'move', x.when, { on: true, notify: true, note: 'Set the new day or time, then confirm.' }) : null;
}

/** Takes one class off its time from the schedule page: dropped, moved to a known time, or off until a time is known. */
export async function takeOff(adminId: number, id: number, how: OffHow, when: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const x = (await upcomingClasses()).find((r) => Number(r.id) === id);
  if (!x) return { ok: false, error: 'This class is over or was removed. Reload the page.' };
  if (how === 'postponed') {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)) return { ok: false, error: 'Choose the new day and time.' };
    if (when === x.when) return { ok: false, error: 'This is the time it already has. Choose the new one.' };
  }
  const row = orderRow(x, how === 'postponed' ? 'move' : 'cancel', how === 'postponed' ? when : x.when, { on: true, notify: true });
  const res = await runPlan(adminId, [{ ...row, msgKind: how === 'cancelled' ? 'cancelled' : 'postponed', notice: offText(how, x.subject, x.when, when, todayPk(), note) }]);
  if (!res.ok) return res;
  const d = res.done[0];
  return d?.ok ? { ok: true } : { ok: false, error: d?.text || 'Not done. Try again.' };
}

/**
 * "Arabic-I class at 7:30 PM, change the time to 7:00 PM" typed on the schedule page: the steps that do it.
 * null = the text is not such an order; [] = it is one, but no coming class fits.
 */
async function orders(text: string): Promise<PlanRow[] | null> {
  const list = await upcomingClasses();
  const known = list.map((x) => x.text).join(' ');
  const lines = text.split('\n').filter((l) => parseOrder(l, known)?.names.length);
  const asked = (lines.length > 1 ? lines : [text]).map((l) => parseOrder(l, known)).filter((c) => c !== null);
  if (!asked.length) return null;
  const items = list.map((x) => ({ id: Number(x.id), when: x.when, text: x.text }));
  const out = new Map<number, PlanRow>();
  for (const c of asked) {
    const pick = pickClasses(c, items, todayPk(), null, []);
    if (!pick.ok) continue;
    for (const h of pick.hits) {
      const x = list.find((y) => Number(y.id) === h.id)!;
      const when = c.verb === 'move' ? newWhen(c, x.when, todayPk()) : x.when;
      const note = pick.unsure ? `${pick.hits.length} classes fit these words: tick the right one.` : c.verb === 'move' ? '' : 'The Zoom class is removed.';
      if (when) out.set(h.id, orderRow(x, c.verb, when, { on: !pick.unsure, notify: c.notify, note }));
      else out.set(h.id, orderRow(x, 'move', x.when, { on: false, notify: false, note: 'This class is already at that time: nothing to do.' }));
    }
  }
  return [...out.values()];
}

/** Fills in when each class's link opens: its own lead, or for a new class 15 minutes, 30 when it is the batch's first (as createLive does). */
export async function withLeads(rows: PlanRow[]): Promise<PlanRow[]> {
  const live = rows.filter((r) => r.action === 'create' || r.action === 'update');
  if (!live.length) return rows;
  const [own, old] = await Promise.all([
    query<{ activity_id: string; lead_min: number }>('SELECT activity_id, lead_min FROM live_classes WHERE activity_id = ANY($1::bigint[])', [live.flatMap((r) => (r.existingId ? [r.existingId] : []))]),
    query<{ batch_id: string }>(
      `SELECT DISTINCT s.batch_id FROM live_classes l JOIN activities a ON a.id = l.activity_id AND NOT a.archived
         JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id WHERE s.batch_id = ANY($1::bigint[])`,
      [live.flatMap((r) => (r.batchId ? [r.batchId] : []))]
    ),
  ]);
  const started = new Set(old.map((r) => Number(r.batch_id)));
  return rows.map((r) => {
    if (r.action === 'update') return { ...r, lead: Number(own.find((o) => Number(o.activity_id) === r.existingId)?.lead_min ?? 15) };
    if (r.action !== 'create' || !r.batchId) return { ...r, lead: undefined };
    const first = !started.has(r.batchId);
    if (r.on) started.add(r.batchId);
    return { ...r, lead: first ? 30 : 15 };
  });
}

/** The pickers (batches, their subjects, Zoom accounts) for rows made earlier, e.g. a WhatsApp proposal opened for changes. */
export async function pickersFor(rows: PlanRow[]): Promise<Preview> {
  const batches = await allBatches();
  const ids = [...new Set(rows.map((r) => r.batchId).filter((id): id is number => Number.isSafeInteger(id) && (id as number) > 0))];
  const [subjects, accounts, coming] = await Promise.all([
    subjectsOfBatches(ids),
    query<{ id: string; label: string }>('SELECT id, label FROM zoom_accounts WHERE active ORDER BY id'),
    upcomingClasses(),
  ]);
  return {
    ok: true,
    rows: await withLeads(rows),
    batches: batches.map((b) => ({ id: Number(b.id), label: b.label })),
    subjects,
    accounts: accounts.map((a) => ({ id: Number(a.id), label: a.label })),
    classes: classOptions(coming),
  };
}

/** Reads pasted schedule messages and proposes what to do. Changes nothing. `typed` = also understand plain orders about classes. */
export async function buildPlan(text: string, typed = false): Promise<Preview> {
  // Zoom invitations for everyone (an orientation) come out first; the rest is read as before.
  const { invites, rest } = splitInvites(text);
  const today = todayPk();
  const openRows = invites.map((i, k): PlanRow => {
    const past = !!i.when && Date.parse(`${i.when}:00+05:00`) < Date.now();
    return {
      key: `i${k}`, action: 'open', on: !!i.when && i.zoneOk && !past, heading: 'Every student', topic: i.title, instructor: '', batchId: null, batchLabel: '', subjectId: null, msgKind: 'new',
      existingId: null, existingLabel: '', title: i.title, when: i.when, minutes: 60, record: false, autoAdd: false, account: null, notify: true, notice: '', link: i.link,
      note: !i.when ? 'Date or time missing: set it.' : past ? 'That time has already passed.' : !i.zoneOk ? 'The time in this invitation is not Pakistan time: set it.' : i.orientation ? '' : 'It does not say orientation: check that it is for every student.',
    };
  });
  if (!invites.length) openRows.push(...((await openOrder(rest)) ?? []));
  const messages = !invites.length && openRows.length ? [] : parseSchedule(rest);
  if (!messages.length && !openRows.length) return { ok: false, error: 'No schedule found in this text. Paste the office message as it is.' };

  const [batches, mem] = await Promise.all([allBatches(), batchMemory()]);
  const rows: PlanRow[] = [...openRows];
  const picked = new Set<number>();
  const plan: { m: ParsedMessage; batchId: number | null }[] = [];
  for (const m of messages) {
    const date = m.classes[0]?.date || today;
    const batchId = pickBatch(batches, m, date, mem);
    if (batchId) picked.add(batchId);
    plan.push({ m, batchId });
  }
  const [subjects, coming] = await Promise.all([subjectsOfBatches([...picked]), upcomingClasses()]);
  const autoAdd = Boolean((await queryOne<{ value: { autoAdd?: boolean } }>("SELECT value FROM app_settings WHERE key = 'recordings'"))?.value?.autoAdd);

  let n = 0;
  for (const { m, batchId } of plan) {
    const heading = [m.course || 'Course not named', m.semester ? `Sem-${m.semester}` : ''].filter(Boolean).join(' · ');
    const subs = batchId ? subjects[String(batchId)] : undefined;
    const b = batchId ? batches.find((x) => Number(x.id) === batchId) : undefined;
    const base = {
      heading, batchId, batchLabel: b ? `${b.course} · ${b.batch}` : '', msgKind: m.kind, minutes: 120, record: autoAdd, autoAdd,
      account: null, instructor: '', existingId: null as number | null, existingLabel: '', notify: true, notice: '',
      note: batchId ? '' : 'Batch not found: pick it.',
    };

    if (m.kind === 'new' || m.kind === 'revised') {
      for (const c of m.classes) {
        const subjectId = pickSubject(subs, c.topic);
        const when = c.date && c.time ? `${c.date}T${c.time}` : '';
        const row: PlanRow = {
          ...base, key: `r${n++}`, action: 'create', on: true, topic: c.topic, instructor: c.instructor, subjectId,
          title: classTitle(c.session, c.date || today, c.topic), when,
          note: !batchId ? 'Batch not found: pick it.' : !subjectId ? 'Subject not found: pick it.' : !when ? 'Date or time missing: set it.' : '',
        };
        if (subjectId) {
          const lives = await liveOfSubject(subjectId);
          const sameDay = lives.filter((l) => pkParts(l.start_at).date === c.date);
          const sameSession = c.session ? lives.find((l) => l.title.includes(`#${c.session}`)) : undefined;
          const twin = sameDay.find((l) => pkParts(l.start_at).local === when);
          if (twin) {
            row.on = false;
            row.existingId = Number(twin.id);
            row.existingLabel = label(twin);
            row.note = 'Already made: nothing to do.';
          } else if (m.kind === 'revised' || sameSession) {
            const target = sameSession ?? sameDay[0];
            if (target) {
              row.action = 'update';
              row.existingId = Number(target.id);
              row.existingLabel = label(target);
              row.minutes = target.duration_min;
              row.note = m.kind === 'revised' ? 'Revised timetable: the class moves to the new time.' : 'This session already has a class: its time is changed.';
            }
          }
        }
        rows.push(row);
      }
      continue;
    }

    // Kindly note: cancelled / not live / other notes. A plain order ("change the time to 7 PM") is done, not sent as a note.
    const off = m.kind === 'cancelled' || m.kind === 'postponed' || m.kind === 'not_live';
    if (off && batchId && m.text.includes('\n')) {
      const found = offRows(m, batchId, subs ?? [], coming);
      if (found.length) {
        rows.push(...found.filter((r) => !rows.some((x) => x.key === r.key)));
        continue;
      }
    }
    // The office's own message about a class that is off never falls back to other classes that only share some words.
    const order = typed && m.kind !== 'not_live' && !(off && batchId && m.text.includes('\n')) ? await orders(m.text) : null;
    if (order?.length) {
      rows.push(...order.filter((r) => !rows.some((x) => x.key === r.key)));
      continue;
    }
    const subjectId = m.topic ? pickSubject(subs, m.topic) : null;
    rows.push({
      ...base,
      key: `r${n++}`,
      action: 'notice',
      on: !order,
      topic: m.topic || 'Notice',
      subjectId,
      title: '',
      when: '',
      // A note keeps the office's words, made short; so does a class that is off when the automatic "today" text would be wrong.
      notice: m.kind === 'note' || m.kind === 'postponed' || !m.topic || !/\btoday|\btonight/i.test(m.text) ? shortNote(m.text) : '',
      note: order
          ? 'This asks to change a class, but no coming class fits. Use “Change time” beside the class, or write its subject and time. Tick this line only to send the words to the students as a reminder.'
        : m.kind === 'note'
          ? 'A note for the students.'
          : `No coming class found${m.topic ? ` for “${m.topic}”` : ''}: only a reminder goes to the students, no class is removed. If there is one, pick it in “Which class?”.`,
    });
  }

  const accounts = await query<{ id: string; label: string }>('SELECT id, label FROM zoom_accounts WHERE active ORDER BY id');
  return {
    ok: true,
    rows: await withLeads(rows),
    batches: batches.map((b) => ({ id: Number(b.id), label: b.label })),
    // Orders can name a class of a batch the text itself was not matched to.
    subjects: { ...subjects, ...(await subjectsOfBatches(rows.flatMap((r) => (r.batchId && !subjects[String(r.batchId)] ? [r.batchId] : [])))) },
    accounts: accounts.map((a) => ({ id: Number(a.id), label: a.label })),
    classes: classOptions(coming),
  };
}

/** The section a new class goes in: one named like class links / recordings, else the first, else a new one. */
async function sectionFor(subjectId: number, adminId: number) {
  const secs = await query<{ id: string; title: string }>('SELECT id, title FROM sections WHERE subject_id = $1 AND NOT archived ORDER BY sort, id', [subjectId]);
  const hit = secs.find((s) => /class|link|record|live|zoom/i.test(s.title)) ?? secs[0];
  if (hit) return Number(hit.id);
  const row = await queryOne<{ id: string }>(
    `INSERT INTO sections (subject_id, title, sort) VALUES ($1, 'Class Links & Recordings', 0) RETURNING id`,
    [subjectId]
  );
  await audit(adminId, 'create', 'section', Number(row!.id), { title: 'Class Links & Recordings', by: 'schedule' });
  return Number(row!.id);
}

export type ApplyResult = { ok: true; done: { key: string; ok: boolean; text: string; id?: number }[] } | { ok: false; error: string };

/** Does the ticked rows, one by one, after checking each again. Each row reports its own result. */
export async function runPlan(adminId: number, rows: PlanRow[], via: 'lms' | 'whatsapp' = 'lms'): Promise<ApplyResult> {
  if (!Array.isArray(rows) || rows.length > 80) return { ok: false, error: 'Too many rows.' };
  const done: { key: string; ok: boolean; text: string; id?: number }[] = [];
  const noticed = new Set<string>();
  const log: string[] = [];
  const today = todayPk();

  for (const r of rows) {
    if (!r || r.on !== true) continue;
    const key = String(r.key ?? '').slice(0, 20);
    const batchId = Math.trunc(Number(r.batchId));
    const subjectId = r.subjectId == null ? null : Math.trunc(Number(r.subjectId));
    const fail = (text: string) => done.push({ key, ok: false, text });

    // For every student: no batch, no class.
    if (r.action === 'open' || r.action === 'openoff') {
      const x = r.action === 'open' ? await saveOpen(adminId, r) : await dropOpen(adminId, Number(r.existingId));
      done.push({ key, ...x });
      if (x.ok) log.push([r.action === 'openoff' ? KIND_LABEL.cancelled : r.link ? 'Orientation' : KIND_LABEL.note, String(r.title ?? '').slice(0, 80), 'Every student', r.link && r.when ? whenText(String(r.when), today) : ''].filter(Boolean).join(' · '));
      continue;
    }

    // Batch and subject must exist and belong together.
    if (!Number.isSafeInteger(batchId) || batchId <= 0 || !(await queryOne('SELECT 1 FROM batches WHERE id = $1 AND NOT archived', [batchId]))) {
      fail('Pick the batch.');
      continue;
    }
    if (subjectId !== null && !(await queryOne('SELECT 1 FROM subjects WHERE id = $1 AND batch_id = $2 AND NOT archived', [subjectId, batchId]))) {
      fail('That subject is not in this batch.');
      continue;
    }
    // A class to change or cancel must be a live class of this batch.
    const existingId = r.existingId == null ? null : Math.trunc(Number(r.existingId));
    if (existingId !== null) {
      const own = await queryOne(
        `SELECT 1 FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
          WHERE a.id = $1 AND a.kind = 'live' AND NOT a.archived AND s.batch_id = $2`,
        [existingId, batchId]
      );
      if (!own) {
        fail('That class is not in this batch any more.');
        continue;
      }
    }

    // Where the class stood before this step, for the reminders about its old time.
    const before = existingId === null ? null : await queryOne<{ start_at: Date | string }>('SELECT start_at FROM live_classes WHERE activity_id = $1', [existingId]);

    let res: { ok: boolean; error?: string; id?: number } = { ok: true };
    let madeId: number | undefined;
    let text = '';
    if (r.action === 'create') {
      if (subjectId === null) {
        fail('Pick the subject.');
        continue;
      }
      // Confirmed on WhatsApp and here, or pressed twice: one class, not two.
      const at = String(r.when ?? '');
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) && (await queryOne(
        `SELECT 1 FROM live_classes l JOIN activities a ON a.id = l.activity_id AND NOT a.archived JOIN sections x ON x.id = a.section_id AND NOT x.archived
          WHERE x.subject_id = $1 AND NOT l.zoom_deleted AND l.start_at = $2::timestamptz`, [subjectId, `${at}:00+05:00`]))) {
        fail('This class is already made: not made again.');
        continue;
      }
      const section = await sectionFor(subjectId, adminId);
      const account = r.account == null ? null : Math.trunc(Number(r.account));
      res = await createLive(adminId, section, String(r.title ?? ''), String(r.when ?? ''), Number(r.minutes), { account, record: !!r.record, autoAdd: !!r.autoAdd });
      text = 'Zoom class made.';
      if (res.ok && 'id' in res) madeId = res.id;
    } else if (r.action === 'update') {
      if (existingId === null) {
        fail('No class to change.');
        continue;
      }
      const now = await queryOne<{ start_at: Date | string; duration_min: number; title: string }>(
        'SELECT l.start_at, l.duration_min, a.title FROM live_classes l JOIN activities a ON a.id = l.activity_id WHERE a.id = $1', [existingId]);
      if (now && pkParts(now.start_at).local === String(r.when) && Number(now.duration_min) === Number(r.minutes) && now.title === String(r.title ?? '').trim()) {
        fail('Nothing changed yet: press “Change time” and set the new time.');
        continue;
      }
      res = await changeLive(adminId, existingId, String(r.title ?? ''), String(r.when ?? ''), Number(r.minutes));
      text = 'Time changed, in Zoom too.';
    } else if (r.action === 'cancel') {
      if (existingId === null) {
        fail('No class to cancel.');
        continue;
      }
      res = await removeActivity(adminId, existingId);
      text = 'Class removed, in Zoom too.';
    } else if (r.action !== 'notice') {
      fail('Unknown step.');
      continue;
    }
    if (!res.ok) {
      fail(res.error || 'Not done.');
      continue;
    }
    if (r.action === 'create' || r.action === 'update') {
      // Said every time: the office gives the class time, and the link opens before it.
      const o = await queryOne<{ at: Date | string }>('SELECT start_at - make_interval(mins => COALESCE(lead_min, 15)) AS at FROM live_classes WHERE activity_id = $1', [madeId ?? existingId]);
      if (o) text += ` The link opens at ${pkTime(o.at)}.`;
    }

    // A short reminder for the students of this batch (once per batch and text).
    const kind: NoticeKind =
      r.action === 'create' ? 'new'
      : r.msgKind === 'postponed' && (r.action === 'update' || r.action === 'cancel') ? 'postponed'
      : r.action === 'update' ? 'moved'
      : r.msgKind === 'not_live' ? 'not_live'
      : r.msgKind === 'cancelled' || r.action === 'cancel' ? 'cancelled'
      : 'note';
    const subject = subjectId
      ? (await queryOne<{ title: string }>('SELECT title FROM subjects WHERE id = $1', [subjectId]))?.title ?? String(r.topic ?? '')
      : String(r.topic ?? '');
    let when = r.action === 'create' || r.action === 'update' ? String(r.when ?? '') : '';
    if (r.action === 'cancel' && existingId !== null) {
      const l = await queryOne<{ start_at: Date | string }>('SELECT start_at FROM live_classes WHERE activity_id = $1', [existingId]);
      if (l) when = pkParts(l.start_at).local;
    }
    log.push([KIND_LABEL[kind], subject.slice(0, 80), String(r.batchLabel || r.heading || '').slice(0, 80), when ? whenText(when, today) : ''].filter(Boolean).join(' · '));
    // Students must not read "class at 8:30, join" beside "cancelled": reminders of the old time are put away (kept, not deleted).
    if (before && (r.action === 'cancel' || r.action === 'update')) {
      const old = await query<{ id: string }>(
        `UPDATE notices SET archived = true
          WHERE batch_id = $1 AND subject = $2 AND NOT archived AND until > now() AND kind IN ('new', 'moved', 'postponed')
            AND (at = $3::timestamptz OR (at IS NULL AND kind <> 'new')) RETURNING id`,
        [batchId, subject.slice(0, 120), new Date(before.start_at).toISOString()]
      );
      for (const o of old) await audit(adminId, 'update', 'notice', Number(o.id), { archived: true, replaced: true });
    }
    const body = (String(r.notice ?? '').trim() || noticeFor(kind, subject, r.action === 'cancel' && kind === 'postponed' ? '' : when, today)).slice(0, 2000);
    if (r.notify === true && body.length >= 2 && !noticed.has(`${batchId}:${body}`)) {
      noticed.add(`${batchId}:${body}`);
      const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) ? `${when}:00+05:00` : null;
      const row = await queryOne<{ id: string }>(
        `INSERT INTO notices (batch_id, body, kind, subject, at, until, created_by)
         VALUES ($1, $2, $3, $4, $5::timestamptz,
                 (date_trunc('day', COALESCE($5::timestamptz, now()) AT TIME ZONE 'Asia/Karachi') + interval '1 day') AT TIME ZONE 'Asia/Karachi', $6)
         RETURNING id`,
        [batchId, body, kind, subject.slice(0, 120), at, adminId]
      );
      await audit(adminId, 'create', 'notice', Number(row!.id), { batch: batchId, kind });
      // Today's class went to another day: that reminder shows on the new day, so the students are told today as well.
      if (r.action === 'update' && before && pkParts(before.start_at).local.slice(0, 10) === today && when.slice(0, 10) !== today) {
        const now = await queryOne<{ id: string }>(
          `INSERT INTO notices (batch_id, body, kind, subject, until, created_by)
           VALUES ($1, $2, $3, $4, (date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') + interval '1 day') AT TIME ZONE 'Asia/Karachi', $5) RETURNING id`,
          [batchId, body, kind, subject.slice(0, 120), adminId]
        );
        await audit(adminId, 'create', 'notice', Number(now!.id), { batch: batchId, kind });
      }
      text = text ? `${text} Students reminded.` : 'Students reminded.';
      revalidatePath(`/learn/${batchId}`);
    }
    done.push({ key, ok: true, text, id: madeId ?? existingId ?? undefined });
  }
  // Lines of the timetable that were made (maybe in another batch or at another time) or left out are not proposed again.
  const handled = rows.filter((r) => r?.tt === true && /^t\d+-\d+-\d{4}$/.test(String(r.key))).flatMap((r): [string, string][] =>
    done.some((d) => d.ok && d.key === r.key) ? [[r.key, 'made']] : r.on !== true && !r.note ? [[r.key, 'left']] : []);
  if (handled.length) {
    const old = (await queryOne<{ value: Record<string, string> }>("SELECT value FROM app_settings WHERE key = 'timetable_done'"))?.value ?? {};
    await query(
      `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('timetable_done', $1::text::jsonb, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [JSON.stringify(Object.fromEntries([...Object.entries(old).filter(([k]) => !handled.some(([h]) => h === k)), ...handled].slice(-400))), adminId]
    );
  }
  await recordRun(adminId, via, log);
  // Remember which batch each course used, for the next message without a batch number.
  await rememberBatches(adminId, [...new Set(rows.filter((r) => r.action === 'create' && done.some((d) => d.ok && d.key === String(r.key))).map((r) => Math.trunc(Number(r.batchId))).filter((x) => x > 0))]);
  revalidatePath('/dashboard');
  revalidatePath('/admin', 'layout');
  return { ok: true, done };
}

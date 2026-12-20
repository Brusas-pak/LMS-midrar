import 'server-only';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { parseSchedule, semesterIn, similarity, type ParsedMessage } from '@/lib/scheduleParse';
import { changeLive, createLive, removeActivity } from '@/lib/liveCore';

export type Option = { id: number; label: string };

/** One proposed step. Nothing happens until the admin confirms; the server checks every row again then. */
export type PlanRow = {
  key: string;
  action: 'create' | 'update' | 'cancel' | 'notice';
  on: boolean; // ticked by default
  heading: string; // "Diploma Islamic Studies · Sem-II"
  topic: string;
  instructor: string;
  batchId: number | null;
  subjectId: number | null;
  existingId: number | null; // the live class to change or cancel
  existingLabel: string;
  title: string;
  when: string; // "2026-12-19T19:30" Pakistan time
  minutes: number;
  record: boolean;
  autoAdd: boolean;
  account: number | null;
  notice: string; // text shown to the batch's students ('' = none)
  note: string; // why this row looks like this
};

export type Preview =
  | { ok: true; rows: PlanRow[]; batches: Option[]; subjects: Record<string, Option[]>; accounts: Option[] }
  | { ok: false; error: string };

type BatchRow = { id: string; label: string; qual: string; course: string; batch: string; status: string; start_date: string | null; end_date: string | null };

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Session #04 (19 Dec 26)", the way the office names classes. */
function classTitle(session: string, date: string, topic: string) {
  const [y, m, d] = date.split('-').map(Number);
  const day = `${String(d).padStart(2, '0')} ${MONTH[m - 1]} ${String(y).slice(2)}`;
  return session ? `Session #${session} (${day})` : `${topic} (${day})`.slice(0, 150);
}

function todayPk() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
}

async function allBatches() {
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
function pickBatch(batches: BatchRow[], m: ParsedMessage, date: string): number | null {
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
    if (b.start_date && b.start_date <= date && (!b.end_date || b.end_date >= date)) score += 0.3;
    if (b.start_date && b.start_date > date) score -= 0.3;
    if (b.start_date) score += Number(b.start_date.replace(/-/g, '')) / 1e11; // newest wins a tie
    if (!best || score > best.score) best = { id: Number(b.id), score };
  });
  const found = best as { id: number; score: number } | null;
  return found && found.score > 0 ? found.id : null;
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

const label = (l: LiveRow) => `${l.title} · ${pkParts(l.start_at).local.replace('T', ' ')}`;

/** Reads pasted schedule messages and proposes what to do. Changes nothing. */
export async function buildPlan(text: string): Promise<Preview> {
  const messages = parseSchedule(String(text ?? ''));
  if (!messages.length) return { ok: false, error: 'No schedule found in this text. Paste the office message as it is.' };

  const batches = await allBatches();
  const today = todayPk();
  const rows: PlanRow[] = [];
  const picked = new Set<number>();
  const plan: { m: ParsedMessage; batchId: number | null }[] = [];
  for (const m of messages) {
    const date = m.classes[0]?.date || today;
    const batchId = pickBatch(batches, m, date);
    if (batchId) picked.add(batchId);
    plan.push({ m, batchId });
  }
  const subjects = await subjectsOfBatches([...picked]);
  const autoAdd = Boolean((await queryOne<{ value: { autoAdd?: boolean } }>("SELECT value FROM app_settings WHERE key = 'recordings'"))?.value?.autoAdd);

  let n = 0;
  for (const { m, batchId } of plan) {
    const heading = [m.course || 'Course not named', m.semester ? `Sem-${m.semester}` : ''].filter(Boolean).join(' · ');
    const subs = batchId ? subjects[String(batchId)] : undefined;
    const base = {
      heading, batchId, minutes: 120, record: autoAdd, autoAdd, account: null, instructor: '',
      existingId: null as number | null, existingLabel: '', notice: '', note: batchId ? '' : 'Batch not found: pick it.',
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
        if (m.kind === 'revised' && batchId) row.notice = m.text;
        rows.push(row);
      }
      continue;
    }

    // Kindly note: cancelled / not live / other notes.
    const subjectId = m.topic ? pickSubject(subs, m.topic) : null;
    let existing: LiveRow | undefined;
    if (subjectId) existing = (await liveOfSubject(subjectId)).find((l) => pkParts(l.start_at).date === today);
    rows.push({
      ...base,
      key: `r${n++}`,
      action: existing && (m.kind === 'cancelled' || m.kind === 'not_live') ? 'cancel' : 'notice',
      on: true,
      topic: m.topic || 'Notice',
      subjectId,
      existingId: existing ? Number(existing.id) : null,
      existingLabel: existing ? label(existing) : '',
      title: '',
      when: '',
      notice: m.text,
      note: existing
        ? m.kind === 'not_live'
          ? 'Not live today: the Zoom class is removed; the recording comes later.'
          : 'Cancelled: the Zoom class is removed.'
        : m.kind === 'note'
          ? 'A note for the students.'
          : `No class found today${m.topic ? ` for “${m.topic}”` : ''}: only the notice is shown.`,
    });
  }

  const accounts = await query<{ id: string; label: string }>('SELECT id, label FROM zoom_accounts WHERE active ORDER BY id');
  return {
    ok: true,
    rows,
    batches: batches.map((b) => ({ id: Number(b.id), label: b.label })),
    subjects,
    accounts: accounts.map((a) => ({ id: Number(a.id), label: a.label })),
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

export type ApplyResult = { ok: true; done: { key: string; ok: boolean; text: string }[] } | { ok: false; error: string };

/** Does the ticked rows, one by one, after checking each again. Each row reports its own result. */
export async function runPlan(adminId: number, rows: PlanRow[]): Promise<ApplyResult> {
  if (!Array.isArray(rows) || rows.length > 80) return { ok: false, error: 'Too many rows.' };
  const done: { key: string; ok: boolean; text: string }[] = [];
  const noticed = new Set<string>();

  for (const r of rows) {
    if (!r || r.on !== true) continue;
    const key = String(r.key ?? '').slice(0, 20);
    const batchId = Math.trunc(Number(r.batchId));
    const subjectId = r.subjectId == null ? null : Math.trunc(Number(r.subjectId));
    const fail = (text: string) => done.push({ key, ok: false, text });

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

    let res: { ok: boolean; error?: string } = { ok: true };
    let text = '';
    if (r.action === 'create') {
      if (subjectId === null) {
        fail('Pick the subject.');
        continue;
      }
      const section = await sectionFor(subjectId, adminId);
      const account = r.account == null ? null : Math.trunc(Number(r.account));
      res = await createLive(adminId, section, String(r.title ?? ''), String(r.when ?? ''), Number(r.minutes), { account, record: !!r.record, autoAdd: !!r.autoAdd });
      text = 'Zoom class made.';
    } else if (r.action === 'update') {
      if (existingId === null) {
        fail('No class to change.');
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

    // The office's words to the students of this batch, once per batch and text.
    const body = String(r.notice ?? '').trim().slice(0, 2000);
    if (body.length >= 2 && !noticed.has(`${batchId}:${body}`)) {
      noticed.add(`${batchId}:${body}`);
      const row = await queryOne<{ id: string }>(
        `INSERT INTO notices (batch_id, body, until, created_by)
         VALUES ($1, $2, (date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') + interval '1 day') AT TIME ZONE 'Asia/Karachi', $3)
         RETURNING id`,
        [batchId, body, adminId]
      );
      await audit(adminId, 'create', 'notice', Number(row!.id), { batch: batchId });
      text = text ? `${text} Notice shown to students.` : 'Notice shown to students.';
      revalidatePath(`/learn/${batchId}`);
    }
    done.push({ key, ok: true, text });
  }
  revalidatePath('/dashboard');
  revalidatePath('/admin', 'layout');
  return { ok: true, done };
}

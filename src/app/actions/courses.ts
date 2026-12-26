'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { batchName, batchStudents, dayText, tellStudents } from '@/lib/studentUpdates';

/** The course tree, top to bottom. Table and parent column per level (fixed list: never from input). */
const LEVELS = {
  qualification: { table: 'qualifications', parent: null },
  course: { table: 'courses', parent: 'qualification_id' },
  batch: { table: 'batches', parent: 'course_id' },
  subject: { table: 'subjects', parent: 'batch_id' },
  section: { table: 'sections', parent: 'subject_id' },
} as const;
export type Level = keyof typeof LEVELS;
const PARENT_TABLE: Record<Level, string> = {
  qualification: '',
  course: 'qualifications',
  batch: 'courses',
  subject: 'batches',
  section: 'subjects',
};

export type ActionResult = { ok: true; id?: number } | { ok: false; error: string };

function level(kind: string) {
  if (typeof kind !== 'string' || !Object.hasOwn(LEVELS, kind)) throw new Error('Unknown level');
  return LEVELS[kind as Level];
}

function cleanTitle(title: string): string | null {
  const t = String(title || '').trim().replace(/\s+/g, ' ');
  return t && t.length <= 150 ? t : null;
}

function refresh(batchId?: number) {
  revalidatePath('/admin/courses');
  if (batchId) revalidatePath(`/admin/batches/${batchId}`);
}

export async function addNode(kind: Level, parentId: number | null, title: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const L = level(kind);
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };

  if (L.parent) {
    const parentTable = PARENT_TABLE[kind];
    const parent = parentId
      ? await queryOne(`SELECT 1 FROM ${parentTable} WHERE id = $1 AND NOT archived`, [parentId])
      : null;
    if (!parent) return { ok: false, error: 'The item above this one was not found.' };
  }

  const row = L.parent
    ? await queryOne<{ id: string }>(
        `INSERT INTO ${L.table} (${L.parent}, title, sort)
         VALUES ($1, $2, COALESCE((SELECT MAX(sort) + 1 FROM ${L.table} WHERE ${L.parent} = $1), 0))
         RETURNING id`,
        [parentId, t]
      )
    : await queryOne<{ id: string }>(
        `INSERT INTO ${L.table} (title, sort)
         VALUES ($1, COALESCE((SELECT MAX(sort) + 1 FROM ${L.table}), 0)) RETURNING id`,
        [t]
      );
  const id = Number(row!.id);
  await audit(admin.id, 'create', kind, id, { title: t, parentId });
  refresh(await batchIdFor(kind, id));
  return { ok: true, id };
}

export async function renameNode(kind: Level, id: number, title: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const L = level(kind);
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };
  const before = await queryOne<{ title: string }>(`SELECT title FROM ${L.table} WHERE id = $1`, [id]);
  if (!before) return { ok: false, error: 'Not found.' };
  await query(`UPDATE ${L.table} SET title = $2 WHERE id = $1`, [id, t]);
  await audit(admin.id, 'rename', kind, id, { from: before.title, to: t });
  refresh(await batchIdFor(kind, id));
  return { ok: true };
}

/** Hides the item. Nothing is deleted, so it can be restored later. */
export async function archiveNode(kind: Level, id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const L = level(kind);
  const row = await queryOne<{ title: string }>(`UPDATE ${L.table} SET archived = true WHERE id = $1 RETURNING title`, [id]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'archive', kind, id, { title: row.title });
  refresh(await batchIdFor(kind, id));
  return { ok: true };
}

/** For subject/section changes, the batch page that shows them. */
async function batchIdFor(kind: Level, id: number): Promise<number | undefined> {
  if (kind === 'batch') return id;
  if (kind === 'subject') {
    const r = await queryOne<{ batch_id: string }>('SELECT batch_id FROM subjects WHERE id = $1', [id]);
    return r ? Number(r.batch_id) : undefined;
  }
  if (kind === 'section') {
    const r = await queryOne<{ batch_id: string }>(
      'SELECT s.batch_id FROM sections x JOIN subjects s ON s.id = x.subject_id WHERE x.id = $1',
      [id]
    );
    return r ? Number(r.batch_id) : undefined;
  }
  return undefined;
}

const tellMoreTime = async (rows: { user_id: string }[], batchId: number, end: string | null) =>
  rows.length > 0 && tellStudents(rows.map((r) => Number(r.user_id)), { about: `course-${batchId}`, cat: 'access', title: 'More time in your course', body: `${await batchName(batchId)}${end ? `, open until ${dayText(end)}` : ''}`, url: `/learn/${batchId}`, batchId });

const STATUSES = ['draft', 'published', 'coming_soon', 'private'] as const;

export async function updateBatch(
  _prev: { error?: string; saved?: boolean; moved?: number } | undefined,
  form: FormData
): Promise<{ error?: string; saved?: boolean; moved?: number }> {
  const admin = await requireUser('admin');
  const id = Number(form.get('id'));
  const title = cleanTitle(String(form.get('title') || ''));
  const status = String(form.get('status') || '');
  const start = String(form.get('start_date') || '') || null;
  const end = String(form.get('end_date') || '') || null;
  const desc = String(form.get('short_desc') || '').trim().slice(0, 300);
  const price = String(form.get('price') || '').trim().slice(0, 40);
  const duration = String(form.get('duration') || '').trim().slice(0, 40);
  const sessionsRaw = String(form.get('sessions') || '').trim();
  const sessions = sessionsRaw ? Number(sessionsRaw) : null;
  const delivery = String(form.get('delivery') || 'live');
  const inPopup = form.get('in_popup') === 'on' && status === 'coming_soon';
  const inOrder = form.get('in_order') === 'on';
  if (!id) return { error: 'Missing batch.' };
  if (sessions !== null && (!Number.isInteger(sessions) || sessions < 1 || sessions > 1000)) return { error: 'Sessions must be a number from 1 to 1000.' };
  if (delivery !== 'live' && delivery !== 'recorded') return { error: 'Pick live or recorded.' };
  if (!title) return { error: 'Write a title (up to 150 characters).' };
  if (!STATUSES.includes(status as (typeof STATUSES)[number])) return { error: 'Pick a status.' };
  if (start && end && end < start) return { error: 'End date is before the start date.' };

  const before = await queryOne<{ end: string | null; status: string }>("SELECT to_char(end_date, 'YYYY-MM-DD') AS end, status FROM batches WHERE id = $1", [id]);
  const row = await queryOne(
    `UPDATE batches SET title = $2, status = $3, start_date = $4, end_date = $5, short_desc = $6,
            price = $7, duration = $8, sessions = $9, delivery = $10, in_popup = $11, in_order = $12
      WHERE id = $1 RETURNING id`,
    [id, title, status, start, end, desc, price, duration, sessions, delivery, inPopup, inOrder]
  );
  if (!row) return { error: 'Batch not found.' };
  await audit(admin.id, 'update', 'batch', id, { title, status, start, end, price, duration, sessions, delivery, inPopup, inOrder });
  // The batch now runs longer: students whose access ran to the old end (or past it) go on to the new end too.
  // Someone given a shorter time than the batch on purpose keeps that; the Students list offers to extend them.
  let moved = 0;
  if (before?.end && (!end || end > before.end)) {
    const rows = await query<{ id: string; was: string; user_id: string }>(
      `WITH t AS (SELECT id, to_char(expires_at, 'YYYY-MM-DD') AS was FROM enrollments
                   WHERE batch_id = $1 AND status = 'allowed' AND expires_at >= $2::date AND ($3::date IS NULL OR expires_at < $3::date) FOR UPDATE)
       UPDATE enrollments e SET expires_at = $3::date FROM t WHERE e.id = t.id RETURNING e.id, t.was, e.user_id`,
      [id, before.end, end]
    );
    moved = rows.length;
    if (moved) await audit(admin.id, 'extend-access', 'batch', id, { to: end, was: rows.map((r) => [Number(r.id), r.was]) });
    await tellMoreTime(rows, id, end);
  }
  if (status === 'published' && before && before.status !== 'published')
    await tellStudents(await batchStudents(id), { about: `course-${id}`, cat: 'access', title: 'Your course is open', body: await batchName(id), url: `/learn/${id}`, batchId: id });
  refresh(id);
  revalidatePath('/');
  revalidatePath('/dashboard');
  return { saved: true, moved };
}

/** Gives students whose own access has run out the rest of the batch (until its end date, or no limit when it has none). */
export async function reopenExpired(batchId: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!Number.isSafeInteger(batchId) || batchId <= 0) return { ok: false, error: 'Batch not found.' };
  const b = await queryOne<{ end: string | null; ended: boolean }>(
    `SELECT to_char(end_date, 'YYYY-MM-DD') AS end, COALESCE(end_date < CURRENT_DATE, false) AS ended FROM batches WHERE id = $1 AND NOT archived`,
    [batchId]
  );
  if (!b) return { ok: false, error: 'Batch not found.' };
  if (b.ended) return { ok: false, error: 'This batch has ended. Give it a later end date first.' };
  const rows = await query<{ id: string; was: string; user_id: string }>(
    `WITH t AS (SELECT id, to_char(expires_at, 'YYYY-MM-DD') AS was FROM enrollments
                 WHERE batch_id = $1 AND status = 'allowed' AND expires_at < CURRENT_DATE FOR UPDATE)
     UPDATE enrollments e SET expires_at = $2::date FROM t WHERE e.id = t.id RETURNING e.id, t.was, e.user_id`,
    [batchId, b.end]
  );
  if (rows.length) await audit(admin.id, 'extend-access', 'batch', batchId, { to: b.end, was: rows.map((r) => [Number(r.id), r.was]) });
  await tellMoreTime(rows, batchId, b.end);
  refresh(batchId);
  revalidatePath('/dashboard');
  return { ok: true };
}

/** Sets or clears a batch's cover picture (key from /api/img). */
export async function setBatchCover(batchId: number, key: string | null): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const { IMAGE_KEY, statFile } = await import('@/lib/storage');
  if (key !== null && (!IMAGE_KEY.test(key) || (await statFile(key)) === null)) return { ok: false, error: 'Upload the picture again.' };
  const row = await queryOne<{ id: string }>('UPDATE batches SET cover_key = $2 WHERE id = $1 AND NOT archived RETURNING id', [batchId, key]);
  if (!row) return { ok: false, error: 'Batch not found.' };
  await audit(admin.id, 'update', 'batch', batchId, { cover: key });
  refresh(batchId);
  revalidatePath('/dashboard');
  return { ok: true };
}

/** Sets who teaches a batch. Trainers taken off are switched off (the row stays, nothing is deleted). */
export async function setBatchTrainers(batchId: number, userIds: number[]): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const ids = [...new Set(userIds.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 30);
  const batch = await queryOne('SELECT id FROM batches WHERE id = $1 AND NOT archived', [batchId]);
  if (!batch) return { ok: false, error: 'Batch not found.' };
  const valid = ids.length
    ? await query<{ id: string }>("SELECT id FROM users WHERE id = ANY($1::bigint[]) AND role = 'trainer' AND active", [ids])
    : [];
  if (valid.length !== ids.length) return { ok: false, error: 'Pick trainers from the list.' };
  // A teacher still chosen for a subject here stays, so no subject is left without its teacher by mistake.
  const busy = await queryOne<{ name: string; subject: string }>(
    `SELECT u.name, s.title AS subject FROM subject_trainers st
       JOIN subjects s ON s.id = st.subject_id AND NOT s.archived
       JOIN batch_trainers bt ON bt.batch_id = s.batch_id AND bt.user_id = st.user_id AND bt.active
       JOIN users u ON u.id = st.user_id AND u.active
      WHERE s.batch_id = $1 AND st.active AND NOT (st.user_id = ANY($2::bigint[])) ORDER BY s.sort, s.id LIMIT 1`,
    [batchId, ids]
  );
  if (busy) return { ok: false, error: `${busy.name} teaches ${busy.subject} here. Choose another teacher for that subject first.` };
  await query('UPDATE batch_trainers SET active = false WHERE batch_id = $1 AND active AND NOT (user_id = ANY($2::bigint[]))', [batchId, ids]);
  if (ids.length)
    await query(
      `INSERT INTO batch_trainers (batch_id, user_id, active) SELECT $1, unnest($2::bigint[]), true
       ON CONFLICT (batch_id, user_id) DO UPDATE SET active = true`,
      [batchId, ids]
    );
  await audit(admin.id, 'update', 'batch', batchId, { trainers: ids });
  refresh(batchId);
  revalidatePath('/');
  return { ok: true };
}

/**
 * Sets who teaches one subject; they become teachers of its batch too. With nobody chosen, every teacher of the batch
 * sees the subject. One statement, so it is saved whole or not at all; rows are switched off, never deleted.
 */
export async function setSubjectTrainers(subjectId: number, userIds: number[]): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!Number.isInteger(subjectId) || !Array.isArray(userIds)) return { ok: false, error: 'Subject not found.' };
  const ids = [...new Set(userIds.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 30);
  const s = await queryOne<{ batch_id: string }>('SELECT s.batch_id FROM subjects s JOIN batches b ON b.id = s.batch_id AND NOT b.archived WHERE s.id = $1 AND NOT s.archived', [subjectId]);
  if (!s) return { ok: false, error: 'Subject not found.' };
  const valid = ids.length ? await query<{ id: string }>("SELECT id FROM users WHERE id = ANY($1::bigint[]) AND role = 'trainer' AND active", [ids]) : [];
  if (valid.length !== ids.length) return { ok: false, error: 'Pick teachers from the list.' };
  const batchId = Number(s.batch_id);
  await query(
    `WITH off AS (UPDATE subject_trainers SET active = false WHERE subject_id = $1 AND active AND NOT (user_id = ANY($3::bigint[]))),
          b AS (INSERT INTO batch_trainers (batch_id, user_id, active) SELECT $2::bigint, u, true FROM unnest($3::bigint[]) u
                ON CONFLICT (batch_id, user_id) DO UPDATE SET active = true)
     INSERT INTO subject_trainers (subject_id, user_id, active) SELECT $1::bigint, u, true FROM unnest($3::bigint[]) u
     ON CONFLICT (subject_id, user_id) DO UPDATE SET active = true`,
    [subjectId, batchId, ids]
  );
  await audit(admin.id, 'update', 'subject', subjectId, { trainers: ids });
  refresh(batchId);
  revalidatePath('/');
  return { ok: true };
}

import { LIVE_TODAY } from './liveToday';
import 'server-only';
import { cache } from 'react';
import { query, queryOne } from '@/lib/db';
import type { CurrentUser } from '@/lib/auth';

/**
 * SQL (enrollment e, batch b): the batch has ended (end date passed) and this student was NOT given time past it.
 * A student whose own access date is later than the batch's end keeps it, even after it goes private.
 */
const ENDED_FOR_STUDENT = `(b.end_date IS NOT NULL AND b.end_date < CURRENT_DATE AND NOT (e.expires_at IS NOT NULL AND e.expires_at > b.end_date))`;

/**
 * SQL condition: this student may open this batch right now. Uses $1 = user id, b = batches alias.
 * Published and not ended; or ended (and so private) but this student was given time past the end.
 */
/** SQL (enrollment e, batch b): this enrollment may open this batch now. The one rule, used everywhere. */
export const OPEN_ROW = `e.status = 'allowed'
             AND (e.expires_at IS NULL OR e.expires_at >= CURRENT_DATE)
             AND NOT ${ENDED_FOR_STUDENT}
             AND NOT b.archived
             AND (b.status = 'published' OR (b.status = 'private' AND b.end_date IS NOT NULL AND b.end_date < CURRENT_DATE))`;

const OPEN_ENROLLMENT = `
  EXISTS (SELECT 1 FROM enrollments e
           WHERE e.user_id = $1 AND e.batch_id = b.id AND ${OPEN_ROW})
  AND NOT b.archived`;

/**
 * SQL condition: in a "watch in order" batch, this recording (a, in section x) waits for an earlier one in the
 * same subject that the student (`user`, a $n placeholder) has not yet watched to 90%. Order: section order, then item order.
 */
export const waitsForEarlier = (user: string) => `
  b.in_order AND a.kind IN ('video', 'audio') AND EXISTS (
    SELECT 1 FROM activities p JOIN sections px ON px.id = p.section_id AND NOT px.archived
     WHERE px.subject_id = x.subject_id AND p.kind IN ('video', 'audio') AND p.visible AND NOT p.archived
       AND (px.sort, px.id, p.sort, p.id) < (x.sort, x.id, a.sort, a.id)
       AND NOT EXISTS (SELECT 1 FROM watch_progress w WHERE w.user_id = ${user} AND w.activity_id = p.id AND w.completed))`;

/**
 * SQL condition: the trainer in `user` (a $n placeholder) teaches this subject (`s` = subjects alias): they are a teacher
 * of its batch, and were chosen for the subject. A subject nobody was chosen for is open to all teachers of the batch.
 * The one rule for what a trainer may see, used everywhere.
 */
export const teachesSubject = (user = '$1', s = 's') => `(
  EXISTS (SELECT 1 FROM batch_trainers bt WHERE bt.batch_id = ${s}.batch_id AND bt.user_id = ${user} AND bt.active)
  AND (EXISTS (SELECT 1 FROM subject_trainers st WHERE st.subject_id = ${s}.id AND st.user_id = ${user} AND st.active)
       OR NOT EXISTS (SELECT 1 FROM subject_trainers st WHERE st.subject_id = ${s}.id AND st.active)))`;

/** SQL condition: this trainer has something to teach in the batch (`b` = the batch id; a batch without subjects yet counts too). */
export const teachesBatch = (user = '$1', b = 'b.id') => `(
  EXISTS (SELECT 1 FROM batch_trainers bt WHERE bt.batch_id = ${b} AND bt.user_id = ${user} AND bt.active)
  AND (EXISTS (SELECT 1 FROM subjects sj WHERE sj.batch_id = ${b} AND NOT sj.archived AND ${teachesSubject(user, 'sj')})
       OR NOT EXISTS (SELECT 1 FROM subjects sj WHERE sj.batch_id = ${b} AND NOT sj.archived)))`;

/** SQL condition: this trainer teaches something in the batch. Uses $1 = user id, b = batches alias. */
export const TEACHES = teachesBatch();

export type Activity = {
  id: string;
  section_id: string;
  batch_id: string;
  subject_id: string;
  kind: string;
  title: string;
  file_key: string | null;
  file_name: string | null;
  mime: string | null;
  size_bytes: string | null;
  url: string | null;
  allow_download: boolean;
};

/**
 * The item if this user may open it, else null.
 * Admins: any item that is not archived. Trainers: items in subjects they teach. Students: visible items in a
 * published batch they are enrolled in.
 */
export async function openableActivity(user: CurrentUser, activityId: number): Promise<Activity | null> {
  if (!Number.isInteger(activityId)) return null;
  const base = `
    SELECT a.id, a.section_id, s.batch_id, s.id AS subject_id, a.kind, a.title, a.file_key, a.file_name, a.mime, a.size_bytes,
           a.url, a.allow_download
      FROM activities a
      JOIN sections x ON x.id = a.section_id AND NOT x.archived
      JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
      JOIN batches b ON b.id = s.batch_id`;
  if (user.role === 'admin') {
    return queryOne<Activity>(`${base} WHERE a.id = $1 AND NOT a.archived`, [activityId]);
  }
  if (user.role === 'trainer') {
    return queryOne<Activity>(`${base} WHERE a.id = $2 AND NOT a.archived AND ${teachesSubject()}`, [user.id, activityId]);
  }
  // A live class opens for students only on its own day (old Zoom links stay closed).
  return queryOne<Activity>(
    `${base} WHERE a.id = $2 AND NOT a.archived AND a.visible AND ${OPEN_ENROLLMENT}
       AND NOT (${waitsForEarlier('$1')})
       AND (a.kind <> 'live' OR EXISTS (SELECT 1 FROM live_classes l WHERE l.activity_id = a.id AND ${LIVE_TODAY}))`,
    [
    user.id,
    activityId,
  ]);
}

/** For a student: the earlier recording this one waits for, or null when it is open (or not waiting). */
export async function waitingFor(userId: number, activityId: number) {
  if (!Number.isInteger(activityId)) return null;
  return queryOne<{ id: string; title: string }>(
    `SELECT p.id, p.title
       FROM activities a
       JOIN sections x ON x.id = a.section_id
       JOIN subjects s ON s.id = x.subject_id
       JOIN batches b ON b.id = s.batch_id AND b.in_order
       JOIN activities p ON p.kind IN ('video', 'audio') AND p.visible AND NOT p.archived
       JOIN sections px ON px.id = p.section_id AND NOT px.archived AND px.subject_id = x.subject_id
      WHERE a.id = $2 AND a.kind IN ('video', 'audio') AND a.visible AND NOT a.archived AND ${OPEN_ENROLLMENT}
        AND (px.sort, px.id, p.sort, p.id) < (x.sort, x.id, a.sort, a.id)
        AND NOT EXISTS (SELECT 1 FROM watch_progress w WHERE w.user_id = $1 AND w.activity_id = p.id AND w.completed)
      ORDER BY px.sort, px.id, p.sort, p.id LIMIT 1`,
    [userId, activityId]
  );
}

/** The batch if this student may open it. */
export async function openableBatch(user: CurrentUser, batchId: number) {
  if (!Number.isInteger(batchId)) return null;
  const sql = `SELECT b.id, b.title, c.title AS course, b.cover_key FROM batches b JOIN courses c ON c.id = b.course_id`;
  if (user.role === 'admin') {
    return queryOne<{ id: string; title: string; course: string; cover_key: string | null }>(`${sql} WHERE b.id = $1 AND NOT b.archived`, [batchId]);
  }
  if (user.role === 'trainer') {
    return queryOne<{ id: string; title: string; course: string; cover_key: string | null }>(`${sql} WHERE b.id = $2 AND NOT b.archived AND ${TEACHES}`, [
      user.id,
      batchId,
    ]);
  }
  return queryOne<{ id: string; title: string; course: string; cover_key: string | null }>(`${sql} WHERE b.id = $2 AND ${OPEN_ENROLLMENT}`, [
    user.id,
    batchId,
  ]);
}

export type MyBatch = {
  id: string;
  title: string;
  course: string;
  status: string;
  enrollment: string;
  expires_at: string | Date | null;
  start_date: string | Date | null;
  end_date: string | null;
  cover_key: string | null;
  /** The student's latest ask for more time on this batch, if any. */
  ask: 'pending' | 'approved' | 'declined' | null;
};

/** All batches a student is enrolled in, with whether each is open, expired or blocked. */
export const myBatches = cache(async (userId: number) => {
  return query<MyBatch>(
    `SELECT b.id, b.title, c.title AS course, b.status, b.start_date, to_char(b.end_date, 'YYYY-MM-DD') AS end_date, b.cover_key, e.expires_at,
            (SELECT r.status FROM access_requests r WHERE r.user_id = e.user_id AND r.batch_id = b.id ORDER BY r.id DESC LIMIT 1) AS ask,
            CASE WHEN e.status = 'blocked' THEN 'blocked'
                 WHEN e.expires_at IS NOT NULL AND e.expires_at < CURRENT_DATE THEN 'expired'
                 WHEN ${ENDED_FOR_STUDENT} THEN 'expired'
                 ELSE 'open' END AS enrollment
       FROM enrollments e
       JOIN batches b ON b.id = e.batch_id AND NOT b.archived
       JOIN courses c ON c.id = b.course_id
      WHERE e.user_id = $1
        AND (b.status IN ('published', 'coming_soon')
             -- ended batches (gone private): shown as ended for 6 months so the student can ask for more time, or while extended
             OR (b.status = 'private' AND b.end_date IS NOT NULL AND b.end_date < CURRENT_DATE
                 AND (b.end_date >= CURRENT_DATE - 180 OR (e.expires_at IS NOT NULL AND e.expires_at > b.end_date))))
      ORDER BY e.created_at DESC`,
    [userId]
  );
});

/** Admins reach every batch; a trainer only the batches they teach something in. For one subject's things use staffCanSeeSubject. */
export async function staffCanSeeBatch(user: CurrentUser, batchId: number): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.role !== 'trainer' || !Number.isInteger(batchId)) return false;
  return Boolean(await queryOne(`SELECT 1 FROM batches b WHERE b.id = $2 AND ${TEACHES}`, [user.id, batchId]));
}

/** Admins reach every subject; a trainer only their own. */
export async function staffCanSeeSubject(user: CurrentUser, subjectId: number): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.role !== 'trainer' || !Number.isInteger(subjectId)) return false;
  return Boolean(await queryOne(`SELECT 1 FROM subjects s WHERE s.id = $2 AND ${teachesSubject()}`, [user.id, subjectId]));
}

/** The subjects of a batch this person may see, in order. `all` = that is every subject of the batch. */
export async function staffSubjects(user: CurrentUser, batchId: number) {
  const rows = await query<{ id: string; title: string; mine: boolean }>(
    `SELECT s.id, s.title, ($2::boolean OR ${teachesSubject()}) AS mine FROM subjects s WHERE s.batch_id = $3 AND NOT s.archived ORDER BY s.sort, s.id`,
    [user.id, user.role === 'admin', batchId]
  );
  const list = rows.filter((r) => r.mine).map(({ id, title }) => ({ id, title }));
  return { list, ids: list.map((s) => Number(s.id)), all: list.length === rows.length };
}

/** SQL condition: the trainer in `user` may add to this folder (x = sections, s = subjects, b = batches): theirs to teach, and opened by the office. */
const TEACHER_ADDS = `x.teacher_adds AND NOT x.archived AND NOT s.archived AND NOT b.archived AND ${teachesSubject()}`;

/** The batch of a folder this person may put a file or link in, else null. Admins: every folder. Trainers: the ones the office opened to them. */
export async function folderToAdd(user: CurrentUser, sectionId: number): Promise<{ batch_id: string } | null> {
  if (!Number.isSafeInteger(sectionId) || sectionId <= 0) return null;
  const from = 'SELECT s.batch_id FROM sections x JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id';
  if (user.role === 'admin') return queryOne(`${from} WHERE x.id = $1 AND NOT x.archived`, [sectionId]);
  if (user.role !== 'trainer') return null;
  return queryOne(`${from} WHERE x.id = $2 AND ${TEACHER_ADDS}`, [user.id, sectionId]);
}

/** May this person change or remove the item? Admins: yes. Trainers: a file or link they added, while its folder is still open to them. */
export async function canChangeItem(user: CurrentUser, activityId: number): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.role !== 'trainer' || !Number.isSafeInteger(activityId)) return false;
  return Boolean(await queryOne(
    `SELECT 1 FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id
      WHERE a.id = $2 AND NOT a.archived AND a.created_by = $1 AND a.kind NOT IN ('live', 'exam') AND ${TEACHER_ADDS}`,
    [user.id, activityId]
  ));
}

import { LIVE_TODAY } from './liveToday';
import 'server-only';
import { query, queryOne } from '@/lib/db';
import type { CurrentUser } from '@/lib/auth';

/** SQL condition: this student may open this batch right now. Uses $1 = user id, b = batches alias. */
const OPEN_ENROLLMENT = `
  EXISTS (SELECT 1 FROM enrollments e
           WHERE e.user_id = $1 AND e.batch_id = b.id AND e.status = 'allowed'
             AND (e.expires_at IS NULL OR e.expires_at >= CURRENT_DATE))
  AND b.status = 'published' AND NOT b.archived`;

/** SQL condition: this trainer is assigned to the batch. Uses $1 = user id, b = batches alias. */
export const TEACHES = `EXISTS (SELECT 1 FROM batch_trainers t WHERE t.user_id = $1 AND t.batch_id = b.id AND t.active)`;

export type Activity = {
  id: string;
  section_id: string;
  batch_id: string;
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
 * Admins: any item that is not archived. Trainers: items in batches they teach. Students: visible items in a
 * published batch they are enrolled in.
 */
export async function openableActivity(user: CurrentUser, activityId: number): Promise<Activity | null> {
  if (!Number.isInteger(activityId)) return null;
  const base = `
    SELECT a.id, a.section_id, s.batch_id, a.kind, a.title, a.file_key, a.file_name, a.mime, a.size_bytes,
           a.url, a.allow_download
      FROM activities a
      JOIN sections x ON x.id = a.section_id AND NOT x.archived
      JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
      JOIN batches b ON b.id = s.batch_id`;
  if (user.role === 'admin') {
    return queryOne<Activity>(`${base} WHERE a.id = $1 AND NOT a.archived`, [activityId]);
  }
  if (user.role === 'trainer') {
    return queryOne<Activity>(`${base} WHERE a.id = $2 AND NOT a.archived AND ${TEACHES}`, [user.id, activityId]);
  }
  // A live class opens for students only on its own day (old Zoom links stay closed).
  return queryOne<Activity>(
    `${base} WHERE a.id = $2 AND NOT a.archived AND a.visible AND ${OPEN_ENROLLMENT}
       AND (a.kind <> 'live' OR EXISTS (SELECT 1 FROM live_classes l WHERE l.activity_id = a.id AND ${LIVE_TODAY}))`,
    [
    user.id,
    activityId,
  ]);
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
  cover_key: string | null;
};

/** All batches a student is enrolled in, with whether each is open, expired or blocked. */
export async function myBatches(userId: number) {
  return query<MyBatch>(
    `SELECT b.id, b.title, c.title AS course, b.status, b.start_date, b.cover_key, e.expires_at,
            CASE WHEN e.status = 'blocked' THEN 'blocked'
                 WHEN e.expires_at IS NOT NULL AND e.expires_at < CURRENT_DATE THEN 'expired'
                 ELSE 'open' END AS enrollment
       FROM enrollments e
       JOIN batches b ON b.id = e.batch_id AND NOT b.archived
       JOIN courses c ON c.id = b.course_id
      WHERE e.user_id = $1 AND b.status IN ('published', 'coming_soon')
      ORDER BY e.created_at DESC`,
    [userId]
  );
}

/** Admins reach every batch; a trainer only the batches they are assigned to. */
export async function staffCanSeeBatch(user: CurrentUser, batchId: number): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.role !== 'trainer' || !Number.isInteger(batchId)) return false;
  return Boolean(await queryOne(`SELECT 1 FROM batches b WHERE b.id = $2 AND ${TEACHES}`, [user.id, batchId]));
}

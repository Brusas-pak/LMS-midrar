import 'server-only';
import { query, queryOne } from '@/lib/db';
import { OPEN_ROW } from '@/lib/access';
import { notify } from '@/lib/push';

export type UpdateCat = 'class' | 'exam' | 'result' | 'letter' | 'access' | 'fees' | 'help';
/**
 * `about` names the thing it is about (invoice-12, class-88): a later update about the same thing takes the
 * earlier one's place, in the list and on the phone.
 */
export type StudentUpdate = { about: string; cat: UpdateCat; title: string; body: string; url: string; batchId?: number | null };

/**
 * Tells students about something the office changed for them: at once on their phone, and for 3 days under
 * "For you". Every staff action that changes something for a student must call this (or notify, when the
 * dashboard already has its own reminder for it). Never throws: the change itself is already saved.
 * Keep secrets and reasons out of the words; they show on a locked phone.
 */
export async function tellStudents(userIds: number[], u: StudentUpdate) {
  const ids = [...new Set(userIds.map(Number))].filter((n) => Number.isSafeInteger(n) && n > 0);
  if (!ids.length) return;
  try {
    const to = await query<{ user_id: string }>(
      `INSERT INTO student_updates (user_id, about, cat, title, body, url, batch_id)
       SELECT id, $2, $3, $4, $5, $6, $7 FROM users WHERE id = ANY($1::bigint[]) AND role = 'student' AND active RETURNING user_id`,
      [ids, u.about.slice(0, 60), u.cat, u.title.slice(0, 80), u.body.slice(0, 300), u.url, u.batchId ?? null]
    );
    await notify(to.map((r) => Number(r.user_id)), { title: u.title, body: u.body, url: u.url, tag: u.about });
  } catch (e) {
    console.error('tellStudents', e);
  }
}

/** Students who can open this batch now. */
export async function batchStudents(batchId: number): Promise<number[]> {
  return (await query<{ user_id: string }>(`SELECT e.user_id FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE e.batch_id = $1 AND ${OPEN_ROW}`, [batchId])).map((r) => Number(r.user_id));
}

/** "Course · Batch", for the words of an update. */
export async function batchName(batchId: number): Promise<string> {
  const r = await queryOne<{ n: string }>(`SELECT c.title || ' · ' || b.title AS n FROM batches b JOIN courses c ON c.id = b.course_id WHERE b.id = $1`, [batchId]);
  return r?.n ?? 'Your course';
}

/** A date like "5 Jan 2027" from YYYY-MM-DD. */
export const dayText = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

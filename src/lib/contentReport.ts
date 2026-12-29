import 'server-only';
import { query } from '@/lib/db';

/**
 * The "All content" report: every student of a batch against every item in it, like the institute's old LMS.
 * A cell is null (not counted: the class was before the student joined), 0 (not opened) or the detail to show
 * ('' = opened, "97%" watched, "45 min" in class, "12/20" in the exam).
 * `only` = just these subjects (a teacher's own). Callers check the user may see the batch first, and take contact details out for trainers.
 */
export type CStudent = { id: number; name: string; email: string; phone: string; status: 'Enrolled' | 'Expired' | 'Unenrolled'; enrolled: string; until: string };
export type CItem = { id: number; subject: string; subjectId: number; section: string; sectionId: number; title: string; kind: string };
export type CCell = null | 0 | string;

export async function loadContent(batchId: number, only: number[] | null = null): Promise<{ students: CStudent[]; items: CItem[]; cells: CCell[][] }> {
  const [students, items] = await Promise.all([
    query<{ id: string; name: string; email: string; phone: string | null; status: string; since: Date | string; enrolled: string; until: string | null; over: boolean }>(
      `SELECT u.id, u.name, u.email, u.phone, e.status, e.created_at AS since,
              to_char(e.created_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') AS enrolled,
              to_char(COALESCE(e.expires_at, b.end_date), 'YYYY-MM-DD') AS until,
              COALESCE(e.expires_at < CURRENT_DATE OR (b.end_date < CURRENT_DATE AND NOT COALESCE(e.expires_at > b.end_date, false)), false) AS over
         FROM enrollments e JOIN users u ON u.id = e.user_id JOIN batches b ON b.id = e.batch_id
        WHERE e.batch_id = $1 AND u.role = 'student' AND u.deleted_at IS NULL ORDER BY lower(u.name), u.id`,
      [batchId]
    ),
    query<{ id: string; title: string; kind: string; subject_id: string; subject: string; section_id: string; section: string; ends: Date | string | null }>(
      `SELECT a.id, a.title, a.kind, s.id AS subject_id, s.title AS subject, x.id AS section_id, x.title AS section,
              l.start_at + l.duration_min * interval '1 minute' AS ends
         FROM activities a
         JOIN sections x ON x.id = a.section_id AND NOT x.archived
         JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
         LEFT JOIN live_classes l ON l.activity_id = a.id
        WHERE s.batch_id = $1 AND NOT a.archived AND a.visible AND (a.kind <> 'live' OR l.start_at <= now())
          AND ($2::bigint[] IS NULL OR s.id = ANY($2::bigint[]))
        ORDER BY s.sort, s.id, x.sort, x.id, a.sort, a.id LIMIT 1000`,
      [batchId, only]
    ),
  ]);
  const ids = items.map((i) => Number(i.id));
  const seen = new Map<string, string>();
  if (ids.length && students.length) {
    const [watch, live, exams, files] = await Promise.all([
      query<{ a: string; u: string; pct: number; done: boolean }>(
        `SELECT activity_id AS a, user_id AS u, completed AS done,
                CASE WHEN duration_sec > 0 THEN LEAST(100, round(seconds_watched * 100.0 / duration_sec))::int ELSE 0 END AS pct
           FROM watch_progress WHERE activity_id = ANY($1::bigint[]) AND (completed OR seconds_watched > 0)`,
        [ids]
      ),
      query<{ a: string; u: string; mins: number }>(
        `SELECT activity_id AS a, user_id AS u, round(sum(seconds) / 60.0)::int AS mins FROM live_attendance WHERE activity_id = ANY($1::bigint[]) GROUP BY 1, 2`,
        [ids]
      ),
      query<{ a: string; u: string; score: string | null; total: string | null }>(
        `SELECT DISTINCT ON (activity_id, user_id) activity_id AS a, user_id AS u, score, total FROM exam_attempts
          WHERE activity_id = ANY($1::bigint[]) AND submitted_at IS NOT NULL ORDER BY activity_id, user_id, score DESC NULLS LAST`,
        [ids]
      ),
      query<{ a: string; u: string }>(`SELECT activity_id AS a, user_id AS u FROM file_views WHERE activity_id = ANY($1::bigint[])`, [ids]),
    ]);
    for (const w of watch) seen.set(`${w.a}:${w.u}`, w.done ? '100%' : Number(w.pct) > 0 ? `${w.pct}%` : '');
    for (const l of live) seen.set(`${l.a}:${l.u}`, Number(l.mins) > 0 ? `${l.mins} min` : '');
    for (const e of exams) seen.set(`${e.a}:${e.u}`, e.score !== null && e.total !== null ? `${Number(e.score)}/${Number(e.total)}` : '');
    for (const f of files) seen.set(`${f.a}:${f.u}`, '');
  }
  return {
    students: students.map((s) => ({
      id: Number(s.id), name: s.name, email: s.email, phone: s.phone ?? '',
      status: s.status !== 'allowed' ? 'Unenrolled' : s.over ? 'Expired' : 'Enrolled',
      enrolled: s.enrolled, until: s.until ?? '',
    })),
    items: items.map((i) => ({ id: Number(i.id), subject: i.subject, subjectId: Number(i.subject_id), section: i.section, sectionId: Number(i.section_id), title: i.title, kind: i.kind })),
    cells: students.map((s) =>
      items.map((i) => {
        const hit = seen.get(`${i.id}:${s.id}`);
        if (hit !== undefined) return hit;
        return i.kind === 'live' && i.ends && new Date(i.ends) < new Date(s.since) ? null : 0;
      })
    ),
  };
}

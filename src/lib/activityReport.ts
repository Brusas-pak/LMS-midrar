import 'server-only';
import { query } from '@/lib/db';
import type { RSession, RStudent } from '@/lib/activityStats';

/**
 * Data for a batch's activity report: its students and every live class that has started, with one letter per
 * student (see activityStats). Rules:
 *  - Live: in the class page for at least 5 minutes (or a quarter of a short class), or opened it in the Zoom app
 *    (the app cannot tell us the minutes, so opening it counts).
 *  - Recording: watched the class's recording at least 5 minutes (or a quarter of a short video), or to the end.
 *  - A student who joined the batch after the class is not counted for it.
 * Callers check the user may see the batch first; `only` = just these subjects (a teacher's own).
 */
export async function loadActivity(batchId: number, only: number[] | null = null): Promise<{ students: RStudent[]; sessions: RSession[] }> {
  const [students, classes] = await Promise.all([
    query<{ id: string; name: string; email: string; phone: string; since: Date | string }>(
      `SELECT u.id, u.name, u.email, u.phone, e.created_at AS since
         FROM enrollments e JOIN users u ON u.id = e.user_id
        WHERE e.batch_id = $1 AND e.status = 'allowed' AND u.role = 'student' AND u.deleted_at IS NULL
        ORDER BY lower(u.name), u.id`,
      [batchId]
    ),
    query<{ id: string; title: string; start_at: Date | string; duration_min: number; subject_id: string; subject: string; rec: string | null }>(
      `SELECT a.id, a.title, l.start_at, l.duration_min, s.id AS subject_id, s.title AS subject, l.recording_activity_id AS rec
         FROM live_classes l
         JOIN activities a ON a.id = l.activity_id AND NOT a.archived
         JOIN sections x ON x.id = a.section_id AND NOT x.archived
         JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
        WHERE s.batch_id = $1 AND l.start_at <= now() AND ($2::bigint[] IS NULL OR s.id = ANY($2::bigint[]))
        ORDER BY l.start_at, a.id`,
      [batchId, only]
    ),
  ]);
  if (!classes.length) return { students: students.map(({ id, name, email, phone }) => ({ id: Number(id), name, email, phone: phone ?? '' })), sessions: [] };

  const ids = classes.map((c) => Number(c.id));
  const recIds = classes.map((c) => (c.rec ? Number(c.rec) : null)).filter((x): x is number => x !== null);
  const [live, watched] = await Promise.all([
    query<{ activity_id: string; user_id: string; secs: number; app: boolean }>(
      `SELECT activity_id, user_id, SUM(seconds)::int AS secs, bool_or(seconds = 0 AND left_at IS NULL AND last_seen = joined_at) AS app
         FROM live_attendance WHERE activity_id = ANY($1::bigint[]) GROUP BY activity_id, user_id`,
      [ids]
    ),
    recIds.length
      ? query<{ activity_id: string; user_id: string; seconds_watched: number; duration_sec: number; completed: boolean }>(
          `SELECT activity_id, user_id, seconds_watched, duration_sec, completed FROM watch_progress WHERE activity_id = ANY($1::bigint[])`,
          [recIds]
        )
      : Promise.resolve([]),
  ]);

  const liveSet = new Set<string>();
  const minutesOf = new Map(classes.map((c) => [String(c.id), Number(c.duration_min) || 60]));
  for (const r of live) {
    const need = Math.min(300, (minutesOf.get(String(r.activity_id)) ?? 60) * 60 * 0.25);
    if (r.app || Number(r.secs) >= need) liveSet.add(`${r.activity_id}:${r.user_id}`);
  }
  const recSet = new Set<string>();
  for (const w of watched) {
    const need = Math.min(300, Number(w.duration_sec) > 0 ? Number(w.duration_sec) * 0.25 : 300);
    if (w.completed || Number(w.seconds_watched) >= need) recSet.add(`${w.activity_id}:${w.user_id}`);
  }

  const sessions: RSession[] = classes.map((c) => {
    const at = new Date(c.start_at).toISOString();
    const marks = students
      .map((s) => {
        if (new Date(s.since).getTime() > new Date(at).getTime() + Number(c.duration_min) * 60_000) return 'x';
        const l = liveSet.has(`${c.id}:${s.id}`);
        const r = c.rec ? recSet.has(`${c.rec}:${s.id}`) : false;
        return l && r ? 'B' : l ? 'L' : r ? 'R' : 'N';
      })
      .join('');
    return { id: Number(c.id), subjectId: Number(c.subject_id), subject: c.subject, title: c.title, at, minutes: Number(c.duration_min), hasRec: !!c.rec, marks };
  });
  return { students: students.map(({ id, name, email, phone }) => ({ id: Number(id), name, email, phone: phone ?? '' })), sessions };
}

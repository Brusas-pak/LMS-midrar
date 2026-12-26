import 'server-only';
import { query, queryOne } from '@/lib/db';
import { teachesBatch, teachesSubject } from '@/lib/access';

/** Numbers for the staff overview. `trainer` = only what that person teaches (null: the whole institute). */
const MINE = (b: string) => `($1::bigint IS NULL OR ${teachesBatch('$1', b)})`;
/** For items (queries with TREE): only those in the trainer's own subjects. */
const MY_SUBJECT = `($1::bigint IS NULL OR ${teachesSubject()})`;
const TREE = `JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id`;

export async function overviewNumbers(trainer: number | null) {
  const [now, weeks] = await Promise.all([
    queryOne<Record<'students' | 'new_students' | 'batches' | 'live' | 'watched' | 'watched_month' | 'files' | 'recordings' | 'certs' | 'certs_month', string>>(
      `SELECT
         CASE WHEN $1::bigint IS NULL THEN (SELECT count(*) FROM users WHERE role = 'student' AND active)
              ELSE (SELECT count(DISTINCT e.user_id) FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE e.status = 'allowed' AND NOT b.archived AND ${MINE('b.id')}) END AS students,
         CASE WHEN $1::bigint IS NULL THEN (SELECT count(*) FROM users WHERE role = 'student' AND active AND created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi')
              ELSE (SELECT count(DISTINCT e.user_id) FROM enrollments e WHERE e.status = 'allowed' AND ${MINE('e.batch_id')} AND e.created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi') END AS new_students,
         (SELECT count(*) FROM batches b WHERE NOT b.archived AND ($1::bigint IS NOT NULL OR b.status = 'published') AND ${MINE('b.id')}) AS batches,
         (SELECT count(*) FROM activities a ${TREE} WHERE NOT a.archived AND NOT b.archived AND a.kind = 'live' AND ${MY_SUBJECT}) AS live,
         (SELECT count(*) FROM activities a ${TREE} WHERE NOT a.archived AND NOT b.archived AND a.kind IN ('video', 'audio') AND ${MY_SUBJECT}) AS recordings,
         (SELECT count(*) FROM activities a ${TREE} WHERE NOT a.archived AND NOT b.archived AND a.kind IN ('pdf', 'image', 'document') AND ${MY_SUBJECT}) AS files,
         (SELECT count(*) FROM watch_progress w JOIN activities a ON a.id = w.activity_id ${TREE} WHERE w.completed AND ${MY_SUBJECT}) AS watched,
         (SELECT count(*) FROM watch_progress w JOIN activities a ON a.id = w.activity_id ${TREE} WHERE w.completed AND w.updated_at > now() - interval '30 days' AND ${MY_SUBJECT}) AS watched_month,
         (SELECT count(*) FROM certificates c WHERE NOT c.revoked AND ($1::bigint IS NULL OR ${MINE('c.batch_id')})) AS certs,
         (SELECT count(*) FROM certificates c WHERE NOT c.revoked AND c.issued_on > CURRENT_DATE - 30 AND ($1::bigint IS NULL OR ${MINE('c.batch_id')})) AS certs_month`,
      [trainer]
    ),
    query<Record<'students' | 'joined' | 'watched' | 'certs', string>>(
      `SELECT CASE WHEN $1::bigint IS NULL THEN (SELECT count(*) FROM users u WHERE u.role = 'student' AND u.active AND u.created_at < w.t)
                   ELSE (SELECT count(DISTINCT e.user_id) FROM enrollments e WHERE e.status = 'allowed' AND ${MINE('e.batch_id')} AND e.created_at < w.t) END AS students,
              (SELECT count(DISTINCT (la.user_id, la.activity_id)) FROM live_attendance la JOIN users u ON u.id = la.user_id AND u.role = 'student' JOIN activities a ON a.id = la.activity_id ${TREE}
                WHERE la.joined_at >= w.t - interval '7 days' AND la.joined_at < w.t AND ${MY_SUBJECT}) AS joined,
              (SELECT count(*) FROM watch_progress p JOIN activities a ON a.id = p.activity_id ${TREE}
                WHERE p.completed AND p.updated_at >= w.t - interval '7 days' AND p.updated_at < w.t AND ${MY_SUBJECT}) AS watched,
              (SELECT count(*) FROM certificates c WHERE NOT c.revoked AND c.created_at < w.t AND ($1::bigint IS NULL OR ${MINE('c.batch_id')})) AS certs
         FROM (SELECT now() - n * interval '7 days' AS t FROM generate_series(6, 0, -1) n) w ORDER BY w.t`,
      [trainer]
    ),
  ]);
  const n = (k: keyof NonNullable<typeof now>) => Number(now?.[k] ?? 0);
  const w = (k: 'students' | 'joined' | 'watched' | 'certs') => weeks.map((r) => Number(r[k]));
  return {
    students: n('students'), newStudents: n('new_students'), batches: n('batches'), live: n('live'), recordings: n('recordings'), files: n('files'),
    watched: n('watched'), watchedMonth: n('watched_month'), certs: n('certs'), certsMonth: n('certs_month'),
    weeks: { students: w('students'), joined: w('joined'), watched: w('watched'), certs: w('certs') },
  };
}

/** Came live, of those who could: classes of the last 30 days against the 30 before (null when there were none). */
export async function liveAttendance(trainer: number | null) {
  const rows = await query<{ recent: boolean; could: string; came: string }>(
    `SELECT (l.start_at > now() - interval '30 days') AS recent, count(*) AS could,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM live_attendance la WHERE la.activity_id = a.id AND la.user_id = e.user_id)) AS came
       FROM live_classes l JOIN activities a ON a.id = l.activity_id AND NOT a.archived ${TREE}
       JOIN enrollments e ON e.batch_id = b.id AND e.status = 'allowed' AND e.created_at < l.start_at + l.duration_min * interval '1 minute'
       JOIN users u ON u.id = e.user_id AND u.role = 'student'
      WHERE NOT b.archived AND l.start_at <= now() AND l.start_at > now() - interval '60 days' AND ${MY_SUBJECT} GROUP BY 1`,
    [trainer]
  );
  const pct = (recent: boolean) => {
    const r = rows.find((x) => x.recent === recent);
    return r && Number(r.could) ? Math.round((Number(r.came) / Number(r.could)) * 100) : null;
  };
  return { now: pct(true), before: pct(false) };
}

export type Day = { day: string; live: number; watched: number };
/** Different students each day for the last 25 days: in a live class, and watching a recording. */
export async function dailyActivity(trainer: number | null): Promise<Day[]> {
  // One pass over each table and a count per day (asking day by day took 40 times as long).
  const perDay = (table: string, at: string) =>
    query<{ day: string; n: string }>(
      `SELECT to_char(r.${at} AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') AS day, count(DISTINCT r.user_id) AS n
         FROM ${table} r JOIN users u ON u.id = r.user_id AND u.role = 'student' JOIN activities a ON a.id = r.activity_id ${TREE}
        WHERE r.${at} >= ((now() AT TIME ZONE 'Asia/Karachi')::date - 24)::timestamp AT TIME ZONE 'Asia/Karachi' AND ${MY_SUBJECT} GROUP BY 1`,
      [trainer]
    );
  const [live, watched] = await Promise.all([perDay('live_attendance', 'joined_at'), perDay('watch_progress', 'updated_at')]);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' });
  const n = (rows: { day: string; n: string }[], d: string) => Number(rows.find((r) => r.day === d)?.n ?? 0);
  return Array.from({ length: 25 }, (_, i) => day.format(new Date(Date.now() - (24 - i) * 86400_000))).map((d) => ({ day: d, live: n(live, d), watched: n(watched, d) }));
}

export async function studentsByCourse(trainer: number | null) {
  const rows = await query<{ label: string; n: string }>(
    `SELECT c.title AS label, count(DISTINCT e.user_id) AS n FROM enrollments e JOIN batches b ON b.id = e.batch_id AND NOT b.archived JOIN courses c ON c.id = b.course_id
      WHERE e.status = 'allowed' AND ${MINE('b.id')} GROUP BY c.id, c.title ORDER BY n DESC, c.title`,
    [trainer]
  );
  return rows.map((r) => ({ label: r.label, value: Number(r.n) }));
}

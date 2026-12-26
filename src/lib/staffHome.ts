import 'server-only';
import { cache } from 'react';
import { query } from '@/lib/db';
import { classStatus } from '@/lib/live';

/**
 * What the staff overview needs, for the website page and the phone app (one read per request).
 * `mine` = only the batches that trainer teaches; null = the whole institute (admins). Callers check the role first.
 */
export type StaffClass = {
  id: number; batchId: number; title: string; course: string; batch: string; startAt: string; minutes: number;
  joined: number; enrolled: number; status: 'live' | 'waiting' | 'upcoming' | 'ended';
};

export const staffClasses = cache(async (mine: number | null): Promise<StaffClass[]> => {
  const rows = await query<{
    id: string; title: string; batch_id: string; batch: string; course: string; start_at: Date | string; duration_min: number; zoom_meeting_id: string; zoom_account_id: string | null; joined: string; enrolled: string;
  }>(
    `SELECT a.id, a.title, s.batch_id, b.title AS batch, co.title AS course, l.start_at, l.duration_min, l.zoom_meeting_id, l.zoom_account_id,
            (SELECT count(DISTINCT t.user_id) FROM live_attendance t WHERE t.activity_id = a.id) AS joined,
            (SELECT count(*) FROM enrollments e WHERE e.batch_id = b.id AND e.status = 'allowed') AS enrolled
       FROM live_classes l
       JOIN activities a ON a.id = l.activity_id AND NOT a.archived
       JOIN sections x ON x.id = a.section_id
       JOIN subjects s ON s.id = x.subject_id
       JOIN batches b ON b.id = s.batch_id AND NOT b.archived
       JOIN courses co ON co.id = b.course_id
      WHERE ($1::bigint IS NULL OR b.id IN (SELECT batch_id FROM batch_trainers WHERE user_id = $1 AND active))
        AND l.start_at + (l.duration_min + 240) * interval '1 minute' > now() AND l.start_at < now() + interval '7 days'
      ORDER BY l.start_at, a.id LIMIT 30`,
    [mine]
  );
  return Promise.all(
    rows.map(async (c) => ({
      id: Number(c.id), batchId: Number(c.batch_id), title: c.title, course: c.course, batch: c.batch, startAt: new Date(c.start_at).toISOString(), minutes: c.duration_min,
      joined: Number(c.joined), enrolled: Number(c.enrolled),
      status: await classStatus(c.start_at, c.duration_min, c.zoom_meeting_id, c.zoom_account_id === null ? null : Number(c.zoom_account_id)),
    }))
  );
});

/** Requests that wait for the office (admins only). */
export type WaitKind = 'signup' | 'ticket' | 'time' | 'password' | 'lor' | 'print';
export type Waiting = { kind: WaitKind; id: string; name: string; what: string; step: string; at: Date | string };

export const waitingForStaff = cache(() =>
  query<Waiting>(
    `(SELECT 'lor' AS kind, r.id::text, r.full_name AS name, c.title || ' · ' || b.title AS what,
             CASE WHEN d.status = 'open' THEN 'Asked to check again' WHEN r.viva_missed_at IS NOT NULL AND r.status = 'viva' THEN 'Viva missed, new time asked' WHEN r.status = 'viva' THEN 'Viva set' WHEN r.status = 'approved' THEN 'Approved, letter to make' ELSE 'New request' END AS step,
             COALESCE(d.created_at, r.updated_at) AS at
        FROM lor_requests r JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
        LEFT JOIN lor_disputes d ON d.request_id = r.id
       WHERE r.status IN ('pending', 'viva') OR d.status = 'open'
          OR (r.status = 'approved' AND NOT EXISTS (SELECT 1 FROM lor_letters l WHERE l.request_id = r.id))
       ORDER BY at LIMIT 50)
     UNION ALL
     (SELECT 'print', q.id::text, q.full_name, t.course_text, CASE WHEN q.status = 'printed' THEN 'Printed, to post' ELSE 'Printed copy asked' END, q.created_at
        FROM certificate_requests q JOIN certificates t ON t.id = q.certificate_id
       WHERE q.status IN ('pending', 'printed')
       ORDER BY q.created_at LIMIT 50)
     UNION ALL
     (SELECT 'time', q.user_id::text, u.name, c.title || ' · ' || b.title, 'Asks for more time', q.created_at
        FROM access_requests q JOIN users u ON u.id = q.user_id JOIN batches b ON b.id = q.batch_id JOIN courses c ON c.id = b.course_id
       WHERE q.status = 'pending' ORDER BY q.created_at LIMIT 50)
     UNION ALL
     (SELECT 'signup', u.id::text, u.name, 'New account', 'Waits for approval', u.created_at
        FROM users u WHERE u.approval = 'pending' AND u.active ORDER BY u.created_at LIMIT 50)
     UNION ALL
     (SELECT 'password', u.id::text, u.name, 'New password', 'Asks for a new password', q.created_at
        FROM password_requests q JOIN users u ON u.id = q.user_id
       WHERE q.status = 'pending' ORDER BY q.created_at LIMIT 50)
     UNION ALL
     (SELECT 'ticket', t.id::text, u.name, t.subject, 'Waits for an answer', t.last_at
        FROM tickets t JOIN users u ON u.id = t.user_id WHERE t.status = 'open' AND (t.last_by IS NULL OR t.last_by = t.user_id) ORDER BY t.last_at LIMIT 50)
     ORDER BY at`
  )
);

/** Exams with written answers still to mark. */
export const examsToMark = cache((mine: number | null) =>
  query<{ id: string; title: string; batch: string; n: string }>(
    `SELECT a.id, a.title, b.title AS batch, count(*) AS n
       FROM exam_attempts t JOIN activities a ON a.id = t.activity_id AND a.kind = 'exam' AND NOT a.archived
       JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id AND NOT b.archived
      WHERE t.needs_marking AND ($1::bigint IS NULL OR b.id IN (SELECT batch_id FROM batch_trainers WHERE user_id = $1 AND active))
      GROUP BY a.id, a.title, b.title ORDER BY min(t.submitted_at) LIMIT 20`,
    [mine]
  )
);

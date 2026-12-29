import 'server-only';
import { audit, query, queryOne } from '@/lib/db';
import { batchName, dayText, tellStudents } from '@/lib/studentUpdates';

/**
 * More time on an expired batch. The student asks (only for a batch whose access really ended, one open ask
 * per batch); an admin sets a new end date or declines. Nothing is ever deleted.
 */
export async function askMoreTime(userId: number, batchId: number, note: string): Promise<{ ok: boolean; error?: string }> {
  const expired = await queryOne(
    `SELECT 1 FROM enrollments e JOIN batches b ON b.id = e.batch_id AND NOT b.archived
      WHERE e.user_id = $1 AND e.batch_id = $2 AND e.status = 'allowed'
        AND ((e.expires_at IS NOT NULL AND e.expires_at < CURRENT_DATE)
             -- the batch ended and no time past its end was given to this student
             OR (b.end_date IS NOT NULL AND b.end_date < CURRENT_DATE AND NOT (e.expires_at IS NOT NULL AND e.expires_at > b.end_date)))`,
    [userId, batchId]
  );
  if (!expired) return { ok: false, error: 'This course has not ended for you.' };
  const r = await queryOne<{ id: string }>(
    `INSERT INTO access_requests (user_id, batch_id, note) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, batch_id) WHERE status = 'pending' DO NOTHING RETURNING id`,
    [userId, batchId, note.trim().replace(/\s+/g, ' ').slice(0, 500)]
  );
  if (r) await audit(userId, 'request', 'access_request', Number(r.id), { batch: batchId });
  return { ok: true };
}

export type AccessRequest = { id: number; userId: number; name: string; email: string; batch: string; course: string; note: string; expired: string; createdAt: string };

export async function pendingAccessRequests(): Promise<AccessRequest[]> {
  const rows = await query<{ id: string; user_id: string; name: string; email: string; batch: string; course: string; note: string; expired: string; created_at: Date }>(
    `SELECT r.id, r.user_id, u.name, u.email, b.title AS batch, c.title AS course, r.note, to_char(LEAST(COALESCE(e.expires_at, b.end_date), COALESCE(b.end_date, e.expires_at)), 'YYYY-MM-DD') AS expired, r.created_at
       FROM access_requests r
       JOIN users u ON u.id = r.user_id AND u.deleted_at IS NULL
       JOIN batches b ON b.id = r.batch_id
       JOIN courses c ON c.id = b.course_id
       LEFT JOIN enrollments e ON e.user_id = r.user_id AND e.batch_id = r.batch_id
      WHERE r.status = 'pending' ORDER BY r.created_at LIMIT 100`
  );
  return rows.map((r) => ({
    id: Number(r.id), userId: Number(r.user_id), name: r.name, email: r.email, batch: r.batch, course: r.course,
    note: r.note, expired: r.expired ?? '', createdAt: new Date(r.created_at).toISOString(),
  }));
}

/**
 * An admin changes one enrolled student's last day, any time (null = no limit of their own). A day after the
 * batch's end gives this student more time than the batch. The old day stays in the audit log, an open ask
 * for more time is answered by it, and the student hears when the course opens again.
 */
export async function setAccessDate(adminId: number, enrollmentId: number, until: string | null): Promise<{ ok: true; batchId: number; userId: number } | { ok: false; error: string }> {
  if (!Number.isSafeInteger(enrollmentId) || enrollmentId <= 0) return { ok: false, error: 'Not found.' };
  if (until !== null) {
    const d = /^20\d{2}-\d{2}-\d{2}$/.test(until) ? new Date(`${until}T00:00:00Z`) : null;
    if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== until) return { ok: false, error: 'Choose a valid day.' };
  }
  const b = await queryOne<{ end: string | null; ended: boolean; soon: boolean }>(
    `SELECT to_char(b.end_date, 'YYYY-MM-DD') AS end, COALESCE(b.end_date < CURRENT_DATE, false) AS ended,
            ($2::date IS NULL OR $2::date <= CURRENT_DATE + interval '5 years') AS soon
       FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE e.id = $1 AND e.status = 'allowed' AND NOT b.archived`,
    [enrollmentId, until]
  );
  if (!b) return { ok: false, error: 'This student is not enrolled any more. Press Enroll again first.' };
  if (!b.soon) return { ok: false, error: 'Choose a day within the next 5 years.' };
  // The batch itself is over: only a day past its end opens the course for this student.
  if (b.ended && until === null) return { ok: false, error: `This batch ended on ${b.end}. Choose a last day for this student.` };
  const r = await queryOne<{ batch_id: string; user_id: string; was: string | null; open: boolean; was_open: boolean }>(
    `WITH t AS (SELECT id, expires_at FROM enrollments WHERE id = $1 AND status = 'allowed' FOR UPDATE)
     UPDATE enrollments e SET expires_at = $2::date FROM t WHERE e.id = t.id
     RETURNING e.batch_id, e.user_id, to_char(t.expires_at, 'YYYY-MM-DD') AS was,
               COALESCE($2::date >= CURRENT_DATE, true) AS open,
               COALESCE(t.expires_at >= CURRENT_DATE, true) AND NOT ($3::boolean AND NOT COALESCE(t.expires_at > $4::date, false)) AS was_open`,
    [enrollmentId, until, b.ended, b.end]
  );
  if (!r) return { ok: false, error: 'This student is not enrolled any more. Press Enroll again first.' };
  const batchId = Number(r.batch_id), userId = Number(r.user_id);
  if (r.open) {
    await query(
      `UPDATE access_requests SET status = 'approved', until = $3::date, decided_by = $4, decided_at = now() WHERE user_id = $1 AND batch_id = $2 AND status = 'pending'`,
      [userId, batchId, until, adminId]
    );
    if (!r.was_open) await tellStudents([userId], { about: `course-${batchId}`, cat: 'access', title: 'More time given', body: `${await batchName(batchId)} is open again.`, url: `/learn/${batchId}`, batchId });
    else if (r.was !== until) await tellStudents([userId], { about: `course-${batchId}`, cat: 'access', title: 'Your course time changed', body: `${await batchName(batchId)}, ${until ? `open until ${dayText(until)}` : 'open with no last day'}`, url: `/learn/${batchId}`, batchId });
  }
  await audit(adminId, 'extend-access', 'enrollment', enrollmentId, { was: r.was, to: until });
  return { ok: true, batchId, userId };
}

/** Approve with a new last day (today or later, at most 3 years ahead) or decline. */
export async function decideAccessRequest(adminId: number, id: number, approve: boolean, until: string): Promise<{ ok: boolean; error?: string }> {
  if (approve) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) return { ok: false, error: 'Pick the new last day.' };
    const ok = await queryOne(`SELECT 1 WHERE $1::date >= CURRENT_DATE AND $1::date <= CURRENT_DATE + interval '3 years'`, [until]);
    if (!ok) return { ok: false, error: 'The new last day must be from today up to 3 years ahead.' };
  }
  const r = await queryOne<{ user_id: string; batch_id: string }>(
    `UPDATE access_requests SET status = $3, until = $4::date, decided_by = $2, decided_at = now()
      WHERE id = $1 AND status = 'pending' RETURNING user_id, batch_id`,
    [id, adminId, approve ? 'approved' : 'declined', approve ? until : null]
  );
  if (!r) return { ok: false, error: 'This request was already handled.' };
  if (approve) {
    await query(`UPDATE enrollments SET expires_at = $3::date WHERE user_id = $1 AND batch_id = $2`, [r.user_id, r.batch_id, until]);
  }
  const course = await batchName(Number(r.batch_id));
  await tellStudents([Number(r.user_id)], { about: `course-${r.batch_id}`, cat: 'access', batchId: Number(r.batch_id), ...(approve
    ? { title: 'More time given', body: `${course}, open until ${dayText(until)}`, url: `/learn/${r.batch_id}` }
    : { title: 'About your request for more time', body: `${course}: it was not approved.`, url: '/dashboard?view=courses' }) });
  await audit(adminId, approve ? 'approve' : 'decline', 'access_request', id, { user: Number(r.user_id), batch: Number(r.batch_id), until: approve ? until : null });
  return { ok: true };
}

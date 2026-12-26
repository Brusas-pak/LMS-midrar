'use server';

import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch } from '@/lib/access';
import { hit, waitText } from '@/lib/rateLimit';
import { batchName, tellStudents } from '@/lib/studentUpdates';

export type ScanResult =
  | { ok: true; state: 'marked' | 'already'; name: string; id: number; at: string }
  | { ok: false; error: string };

const CODE = /^AM-[A-Za-z0-9_-]{12}$/;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }); // yyyy-mm-dd

/**
 * Staff scan a student's card. Marks today's attendance in the chosen batch, once per day.
 * Admins: any batch. Trainers: only batches they teach. The student must be enrolled and allowed.
 */
export async function scanCard(batchId: number, code: string): Promise<ScanResult> {
  const staff = await requireUser('admin', 'trainer');
  const v = await hit('qrScan', staff.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  if (!Number.isSafeInteger(batchId) || !(await staffCanSeeBatch(staff, batchId))) return { ok: false, error: 'You cannot take attendance for this batch.' };
  const c = String(code ?? '').trim();
  if (!CODE.test(c)) return { ok: false, error: 'This is not an Al Midrar student card.' };
  const s = await queryOne<{ id: string; name: string; allowed: boolean | null }>(
    `SELECT u.id, u.name, (SELECT e.status = 'allowed' FROM enrollments e WHERE e.user_id = u.id AND e.batch_id = $2) AS allowed
       FROM users u WHERE u.card_code = $1 AND u.role = 'student' AND u.active`,
    [c, batchId]
  );
  if (!s) return { ok: false, error: 'Card not found, or the account is disabled.' };
  if (!s.allowed) return { ok: false, error: `${s.name} is not enrolled in this batch.` };
  const day = today();
  const row = await queryOne<{ created_at: Date | string }>(
    `INSERT INTO qr_attendance (user_id, batch_id, day, scanned_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, batch_id, day) DO NOTHING RETURNING created_at`,
    [Number(s.id), batchId, day, staff.id]
  );
  const at = (when: Date | string) => new Date(when).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });
  if (!row) {
    const was = await queryOne<{ created_at: Date | string }>('SELECT created_at FROM qr_attendance WHERE user_id = $1 AND batch_id = $2 AND day = $3', [Number(s.id), batchId, day]);
    return { ok: true, state: 'already', name: s.name, id: Number(s.id), at: was ? at(was.created_at) : '' };
  }
  await audit(staff.id, 'qr_attendance', 'batch', batchId, { student: Number(s.id), day });
  await tellStudents([Number(s.id)], { about: `present-${batchId}-${day}`, cat: 'class', title: 'Attendance marked', body: `${await batchName(batchId)}, today`, url: `/learn/${batchId}`, batchId });
  return { ok: true, state: 'marked', name: s.name, id: Number(s.id), at: at(row.created_at) };
}

export type DayRow = { id: number; name: string; at: string };

/** Today's marks for a batch (for the list beside the camera). */
export async function todaysAttendance(batchId: number): Promise<{ ok: true; rows: DayRow[]; enrolled: number } | { ok: false; error: string }> {
  const staff = await requireUser('admin', 'trainer');
  if (!Number.isSafeInteger(batchId) || !(await staffCanSeeBatch(staff, batchId))) return { ok: false, error: 'You cannot see this batch.' };
  const rows = await query<{ id: string; name: string; created_at: Date | string }>(
    `SELECT u.id, u.name, q.created_at FROM qr_attendance q JOIN users u ON u.id = q.user_id
      WHERE q.batch_id = $1 AND q.day = $2 ORDER BY q.created_at DESC`,
    [batchId, today()]
  );
  const n = await queryOne<{ n: string }>("SELECT count(*) AS n FROM enrollments WHERE batch_id = $1 AND status = 'allowed'", [batchId]);
  return {
    ok: true,
    enrolled: Number(n?.n ?? 0),
    rows: rows.map((r) => ({ id: Number(r.id), name: r.name, at: new Date(r.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' }) })),
  };
}

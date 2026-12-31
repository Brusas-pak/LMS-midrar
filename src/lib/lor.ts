import 'server-only';
import crypto from 'node:crypto';
import { audit, query, queryOne } from '@/lib/db';
import { esc, mailConfigured, sendMail } from '@/lib/mail';
import { tellStudents } from '@/lib/studentUpdates';
import { siteUrl } from '@/lib/siteUrl';
import { notify, notifyOnce } from '@/lib/push';
import { emailButton, emailCode, emailNote, emailPage, emailRows, emailSmall, greeting } from '@/lib/emailLayout';
import { formatClassTime } from '@/lib/live';
import { batchResult } from '@/lib/results';

/**
 * Letters of Recommendation inside the LMS (moved in from the LoR portal).
 * pending → viva (a Zoom meeting, made like a class) → approved | rejected. A student may withdraw while it is open,
 * and object to a rejection once within DISPUTE_DAYS. Every change is kept in lor_history; nothing is deleted.
 */

export const DISPUTE_DAYS = 14;
export type LorStatus = 'pending' | 'viva' | 'approved' | 'rejected' | 'withdrawn';
type Result = { ok: boolean; error?: string; id?: number; ref?: string };

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (v: unknown, max: number) => String(v ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

/** Viva join opens 15 minutes before and closes 30 minutes after the planned end. */
export function vivaOpen(vivaAt: Date | string | null, min: number | null, now = Date.now()) {
  if (!vivaAt) return false;
  const t = new Date(vivaAt).getTime();
  return now >= t - 15 * 60_000 && now <= t + ((min ?? 20) + 30) * 60_000;
}

async function log(requestId: number, from: string, to: string, actorId: number | null, note = '', vivaAt: string | null = null) {
  await query('INSERT INTO lor_history (request_id, from_status, to_status, actor_id, viva_at, note) VALUES ($1, $2, $3, $4, $5, $6)', [
    requestId, from, to, actorId, vivaAt, note.slice(0, 1000),
  ]);
}

// ── Student side ────────────────────────────────────────────────────────────

/** `end`: the batch's end date (YYYY-MM-DD), to pick the course that is finishing. */
export type LorCourse = { batchId: number; label: string; end: string | null };
export type MyLor = {
  id: number; ref: string; batchId: number; course: string; batch: string; status: LorStatus; note: string; copy: 'soft' | 'hard';
  vivaAt: string | null; vivaMin: number | null; createdAt: string; updatedAt: string;
  /** A viva was set at some point (decided without one: the Viva step shows as skipped). */
  hadViva: boolean;
  /** A viva was set after the request to check again was accepted (the re-check round). */
  recheckViva: boolean;
  /** When the student said they missed the viva and asked for a new time. */
  vivaMissedAt: string | null;
  dispute: { status: 'open' | 'accepted' | 'declined'; reason: string; reply: string; createdAt: string } | null;
  disputeUntil: string | null; // ISO, while a rejected one can still be disputed
  /** The finished letter, once the office has made it. */
  letter: { left: number; at: string } | null;
};

/** Courses the student may ask a letter for: enrolled (allowed), batch not archived, no open or approved request. */
export async function lorCourses(userId: number): Promise<LorCourse[]> {
  const rows = await query<{ batch_id: string; course: string; batch: string; end_date: string | null }>(
    `SELECT e.batch_id, c.title AS course, b.title AS batch, to_char(b.end_date, 'YYYY-MM-DD') AS end_date
       FROM enrollments e JOIN batches b ON b.id = e.batch_id AND NOT b.archived JOIN courses c ON c.id = b.course_id
      WHERE e.user_id = $1 AND e.status = 'allowed'
        AND NOT EXISTS (SELECT 1 FROM lor_requests r WHERE r.user_id = $1 AND r.batch_id = e.batch_id AND r.status IN ('pending', 'viva', 'approved'))
        AND NOT EXISTS (SELECT 1 FROM lor_requests r JOIN lor_disputes d ON d.request_id = r.id AND d.status = 'open' WHERE r.user_id = $1 AND r.batch_id = e.batch_id)
      ORDER BY c.title, b.title`,
    [userId]
  );
  return rows.map((r) => ({ batchId: Number(r.batch_id), label: `${r.course} · ${r.batch}`, end: r.end_date }));
}

/**
 * The course to put in the form first: the one finishing now (ended in the last 60 days or ending in the
 * next 14, closest to today first), else the only one. The student can still choose another.
 */
export function finishingCourse(courses: LorCourse[], today: string, from: string, to: string): number | null {
  const near = courses
    .filter((c) => c.end && c.end >= from && c.end <= to)
    .sort((a, b) => Math.abs(Date.parse(a.end!) - Date.parse(today)) - Math.abs(Date.parse(b.end!) - Date.parse(today)));
  if (near.length) return near[0].batchId;
  return courses.length === 1 ? courses[0].batchId : null;
}

export async function myLors(userId: number): Promise<MyLor[]> {
  const rows = await query<{
    id: string; ref: string; batch_id: string; course: string; batch: string; status: LorStatus; student_note: string; copy: 'soft' | 'hard';
    viva_at: Date | null; viva_min: number | null; created_at: Date; updated_at: Date; decided_at: Date | null; had_viva: boolean;
    recheck_viva: boolean; viva_missed_at: Date | null; l_left: number | null; l_at: Date | null;
    d_status: 'open' | 'accepted' | 'declined' | null; d_reason: string | null; d_reply: string | null; d_created: Date | null;
  }>(
    `SELECT r.id, r.ref, r.batch_id, c.title AS course, b.title AS batch, r.status, r.student_note, r.copy, r.viva_at, r.viva_min,
            r.created_at, r.updated_at, r.decided_at, d.status AS d_status, d.reason AS d_reason, d.reply AS d_reply, d.created_at AS d_created,
            (r.viva_at IS NOT NULL OR EXISTS (SELECT 1 FROM lor_history h WHERE h.request_id = r.id AND h.to_status = 'viva')) AS had_viva,
            (d.status = 'accepted' AND EXISTS (SELECT 1 FROM lor_history h WHERE h.request_id = r.id AND h.to_status = 'viva' AND h.created_at > d.created_at)) AS recheck_viva,
            r.viva_missed_at, l.downloads_allowed - l.downloads_used AS l_left, l.made_at AS l_at
       FROM lor_requests r JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
       LEFT JOIN lor_letters l ON l.request_id = r.id AND r.status = 'approved'
       LEFT JOIN lor_disputes d ON d.request_id = r.id
      WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 50`,
    [userId]
  );
  const now = Date.now();
  return rows.map((r) => {
    const until = r.status === 'rejected' && r.decided_at && !r.d_status ? new Date(r.decided_at).getTime() + DISPUTE_DAYS * 86400_000 : 0;
    return {
      id: Number(r.id), ref: r.ref, batchId: Number(r.batch_id), course: r.course, batch: r.batch, status: r.status, note: r.student_note, copy: r.copy,
      vivaAt: r.viva_at ? new Date(r.viva_at).toISOString() : null, vivaMin: r.viva_min, hadViva: Boolean(r.had_viva),
      recheckViva: Boolean(r.recheck_viva), vivaMissedAt: r.viva_missed_at ? new Date(r.viva_missed_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
      dispute: r.d_status ? { status: r.d_status, reason: r.d_reason ?? '', reply: r.d_reply ?? '', createdAt: new Date(r.d_created!).toISOString() } : null,
      disputeUntil: until > now ? new Date(until).toISOString() : null,
      letter: r.l_at ? { left: Number(r.l_left), at: new Date(r.l_at).toISOString() } : null,
    };
  });
}

export type LorInput = { batchId: number; fullName: string; age: string | number; address: string; mapLink: string; phone: string; purpose: string; copy: string; declaration: boolean };

export async function applyLor(userId: number, input: LorInput): Promise<Result> {
  const batchId = Math.trunc(Number(input.batchId));
  const fullName = clean(input.fullName, 100);
  const age = Math.trunc(Number(input.age));
  const address = clean(input.address, 300);
  const mapLink = clean(input.mapLink, 300);
  const phone = clean(input.phone, 30);
  const purpose = cleanLong(input.purpose, 1500);
  const copy = input.copy === 'hard' ? 'hard' : 'soft';
  if (!(await lorCourses(userId)).some((c) => c.batchId === batchId)) return { ok: false, error: 'Pick one of your courses.' };
  if (fullName.length < 2 || !/\p{L}/u.test(fullName)) return { ok: false, error: 'Write your full name as it should appear on the letter.' };
  if (!Number.isInteger(age) || age < 10 || age > 120) return { ok: false, error: 'Write your age (10 to 120).' };
  if (address.length < 3) return { ok: false, error: 'Write your address.' };
  if (mapLink && !/^https:\/\/www\.google\.com\/maps\?q=-?\d{1,3}(\.\d+)?,-?\d{1,3}(\.\d+)?$/.test(mapLink)) return { ok: false, error: 'The location link is not valid. Add it again.' };
  if (phone && !/^\+?[\d\s-]{7,20}$/.test(phone)) return { ok: false, error: 'Write a valid phone number, or leave it empty.' };
  if (purpose.length < 10) return { ok: false, error: 'Write your current qualification and why you need the letter.' };
  if (!input.declaration) return { ok: false, error: 'Please tick the confirmation at the end.' };

  // Hard to guess, so a reference alone never reveals someone else's request.
  for (let i = 0; i < 3; i++) {
    const ref = `LOR-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    try {
      const r = await queryOne<{ id: string }>(
        `INSERT INTO lor_requests (ref, user_id, batch_id, full_name, age, address, map_link, phone, purpose, copy)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [ref, userId, batchId, fullName, age, address, mapLink, phone, purpose, copy]
      );
      const id = Number(r!.id);
      await log(id, '', 'pending', userId);
      await audit(userId, 'create', 'lor_request', id, { batch: batchId, copy });
      await mailStudent(id, 'received');
      return { ok: true, id, ref };
    } catch (e) {
      const msg = String((e as Error)?.message ?? '');
      if (msg.includes('lor_requests_one')) return { ok: false, error: 'You already have a request for this course.' };
      if (!msg.includes('lor_requests_ref')) throw e;
    }
  }
  return { ok: false, error: 'Could not save. Please try again.' };
}

/**
 * The student missed the viva: once its time (plus 30 minutes) has passed, they ask for a new time.
 * Once per viva; the office sets a new one (the old Zoom meeting is removed then) or decides.
 */
export async function askNewVivaTime(userId: number, id: number, note: string): Promise<Result> {
  const r = await queryOne(
    `UPDATE lor_requests SET viva_missed_at = now(), viva_missed_note = $3, updated_at = now()
      WHERE id = $1 AND user_id = $2 AND status = 'viva' AND viva_missed_at IS NULL
        AND viva_at + (COALESCE(viva_min, 15) + 30) * interval '1 minute' < now() RETURNING id`,
    [id, userId, note.replace(/\s+/g, ' ').trim().slice(0, 500)]
  );
  if (!r) return { ok: false, error: 'You can ask for a new time only after your viva time has passed, once.' };
  await log(id, 'viva', 'viva', userId, 'Missed the viva and asked for a new time.');
  await audit(userId, 'viva_missed', 'lor_request', id, {});
  return { ok: true };
}

/** The student takes back a request that is still being checked. Its viva meeting is removed from Zoom. */
export async function withdrawLor(userId: number, id: number): Promise<Result> {
  const r = await queryOne<{ status: LorStatus; zoom_meeting_id: string | null; zoom_account_id: string | null }>(
    `UPDATE lor_requests n SET status = 'withdrawn', updated_at = now()
       FROM (SELECT id, status, zoom_meeting_id, zoom_account_id FROM lor_requests WHERE id = $1 AND user_id = $2 AND status IN ('pending', 'viva') FOR UPDATE) o
      WHERE n.id = o.id RETURNING o.status, o.zoom_meeting_id, o.zoom_account_id`,
    [id, userId]
  );
  if (!r) return { ok: false, error: 'This request can no longer be withdrawn.' };
  await removeMeeting(r.zoom_meeting_id, r.zoom_account_id);
  await log(id, r.status, 'withdrawn', userId);
  await audit(userId, 'withdraw', 'lor_request', id, {});
  return { ok: true };
}

export async function disputeLor(userId: number, id: number, reason: string): Promise<Result> {
  const text = cleanLong(reason, 1500);
  if (text.length < 20) return { ok: false, error: 'Explain in a few lines (at least 20 characters) why it should be checked again.' };
  const mine = (await myLors(userId)).find((x) => x.id === id);
  if (!mine || !mine.disputeUntil) return { ok: false, error: 'This request cannot be disputed.' };
  const r = await queryOne<{ id: string }>(
    `INSERT INTO lor_disputes (request_id, reason) VALUES ($1, $2) ON CONFLICT (request_id) DO NOTHING RETURNING id`,
    [id, text]
  );
  if (!r) return { ok: false, error: 'You have already disputed this decision.' };
  await log(id, 'rejected', 'rejected', userId, 'Student asked to check again.');
  await audit(userId, 'dispute', 'lor_request', id, {});
  return { ok: true };
}

/** Where the viva button leads. Students: only their own, only around the viva time. Staff (admins): any request in viva. */
export async function vivaUrl(user: { id: number; role: string }, id: number): Promise<string | null> {
  const r = await queryOne<{ user_id: string; status: LorStatus; viva_at: Date | null; viva_min: number | null; zoom_meeting_id: string | null; zoom_account_id: string | null }>(
    'SELECT user_id, status, viva_at, viva_min, zoom_meeting_id, zoom_account_id FROM lor_requests WHERE id = $1',
    [id]
  );
  if (!r || r.status !== 'viva' || !r.zoom_meeting_id) return null;
  const staff = user.role === 'admin';
  if (!staff && (Number(r.user_id) !== user.id || !vivaOpen(r.viva_at, r.viva_min))) return null;
  const { getMeeting } = await import('@/lib/zoom');
  const m = await getMeeting(r.zoom_meeting_id, r.zoom_account_id === null ? null : Number(r.zoom_account_id));
  const url = staff ? m.start_url : m.join_url;
  return /^https:\/\/([a-z0-9-]+\.)*zoom\.us\//.test(url) ? url : null;
}

/** Vivas of today (Pakistan date) that are still to be held, for the office's assistant. */
export async function todaysVivas() {
  return query<{ id: string; ref: string; name: string; course: string; viva_at: Date | string }>(
    `SELECT r.id, r.ref, r.full_name AS name, c.title AS course, r.viva_at
       FROM lor_requests r JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
      WHERE r.status = 'viva' AND (r.viva_at AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date
      ORDER BY r.viva_at LIMIT 100`
  );
}

/** Staff opened the viva in Zoom while the student may join: call them, once per viva time, unless they pressed Join already. */
export async function callToViva(id: number) {
  const r = await queryOne<{ user_id: string; ref: string; viva_at: Date; viva_min: number | null; at: string; joined: boolean }>(
    `SELECT user_id, ref, viva_at, viva_min, floor(extract(epoch FROM viva_at))::bigint AS at,
            EXISTS (SELECT 1 FROM audit_log l WHERE l.entity = 'lor_request' AND l.entity_id = r.id AND l.user_id = r.user_id AND l.action = 'join_viva' AND l.at > r.viva_at - interval '20 minutes') AS joined
       FROM lor_requests r WHERE id = $1 AND status = 'viva'`,
    [id]
  );
  if (!r || r.joined || !vivaOpen(r.viva_at, r.viva_min)) return;
  await notifyOnce([Number(r.user_id)], `viva-${id}-${r.at}-host`, { title: 'Your teacher is waiting in the viva', body: 'Tap, then press Join viva.', url: `/dashboard/lor?id=${r.ref}`, tag: `viva-${id}` }, true);
}

// ── Staff side ──────────────────────────────────────────────────────────────

export type LorRow = {
  id: number; ref: string; name: string; email: string; phone: string; course: string; batch: string; status: LorStatus; copy: string; vivaAt: string | null; createdAt: string;
  decidedAt: string | null; disputeOpen: boolean; handler: string | null; handlerId: number | null; letter: 'none' | 'ready' | 'downloaded';
};
/** by: an admin's id, or 0 for requests nobody has taken. month: YYYY-MM of the day it was sent (Pakistan time). */
export type LorFilter = { show: string; q?: string; by?: number | null; month?: string };

export async function listLors({ show, q = '', by = null, month = '' }: LorFilter, limit = 300): Promise<LorRow[]> {
  const args: unknown[] = [];
  const arg = (v: unknown) => `$${args.push(v)}`;
  const where = [
    show === 'open' ? "(r.status IN ('pending', 'viva') OR d.status = 'open' OR (r.status = 'approved' AND l.request_id IS NULL))"
      : show === 'letters' ? "r.status = 'approved' AND l.request_id IS NULL"
      : show === 'disputes' ? "d.status = 'open'"
      : ['pending', 'viva', 'approved', 'rejected', 'withdrawn'].includes(show) ? `r.status = ${arg(show)}`
      : 'true',
  ];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
  // position(), not LIKE: a % or _ typed in the search box is just a character.
  for (const w of words) where.push(`position(${arg(w.slice(0, 60))} in lower(concat_ws(' ', r.full_name, u.name, u.email, r.phone, u.phone, r.ref, c.title, b.title))) > 0`);
  if (by !== null) where.push(by === 0 ? 'r.handled_by IS NULL' : `r.handled_by = ${arg(by)}::bigint`);
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) where.push(`to_char(r.created_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM') = ${arg(month)}`);
  const rows = await query<{
    id: string; ref: string; name: string; email: string; phone: string; course: string; batch: string; status: LorStatus; copy: string; viva_at: Date | null; created_at: Date;
    decided_at: Date | null; d_status: string | null; handler: string | null; handled_by: string | null; used: number | null;
  }>(
    `SELECT r.id, r.ref, r.full_name AS name, u.email, r.phone, c.title AS course, b.title AS batch, r.status, r.copy, r.viva_at, r.created_at, r.decided_at, d.status AS d_status,
            h.name AS handler, r.handled_by, l.downloads_used AS used
       FROM lor_requests r JOIN users u ON u.id = r.user_id JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
       LEFT JOIN lor_disputes d ON d.request_id = r.id LEFT JOIN users h ON h.id = r.handled_by LEFT JOIN lor_letters l ON l.request_id = r.id
      WHERE ${where.join(' AND ')}
      ORDER BY (r.status = 'viva') DESC, CASE WHEN r.status = 'viva' THEN r.viva_at END NULLS LAST,
               (r.status = 'pending' OR d.status IS NOT DISTINCT FROM 'open') DESC, (r.status = 'approved' AND l.request_id IS NULL) DESC, r.created_at DESC
      LIMIT ${Math.trunc(limit)}`,
    args
  );
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
  return rows.map((r) => ({
    id: Number(r.id), ref: r.ref, name: r.name, email: r.email, phone: r.phone, course: r.course, batch: r.batch, status: r.status, copy: r.copy,
    vivaAt: iso(r.viva_at), createdAt: iso(r.created_at)!, decidedAt: iso(r.decided_at), disputeOpen: r.d_status === 'open',
    handler: r.handler, handlerId: r.handled_by === null ? null : Number(r.handled_by), letter: r.used === null ? 'none' : Number(r.used) > 0 ? 'downloaded' : 'ready',
  }));
}

export async function lorCounts() {
  const r = await queryOne<{ open: string; disputes: string; letters: string }>(
    `SELECT (SELECT count(*) FROM lor_requests WHERE status IN ('pending', 'viva')) AS open,
            (SELECT count(*) FROM lor_disputes WHERE status = 'open') AS disputes,
            (SELECT count(*) FROM lor_requests r WHERE status = 'approved' AND NOT EXISTS (SELECT 1 FROM lor_letters l WHERE l.request_id = r.id)) AS letters`
  );
  return { open: Number(r?.open ?? 0), disputes: Number(r?.disputes ?? 0), letters: Number(r?.letters ?? 0) };
}

/** The people who can look after a request: active admins. */
export async function lorStaff(): Promise<{ id: number; name: string }[]> {
  return (await query<{ id: string; name: string }>("SELECT id, name FROM users WHERE role = 'admin' AND active ORDER BY name")).map((u) => ({ id: Number(u.id), name: u.name }));
}

/** Hands a request to an admin (null = nobody). The first to act on a request gets it by itself. */
export async function assignLor(adminId: number, id: number, staffId: number | null): Promise<Result> {
  const to = staffId === null ? null : await queryOne<{ name: string }>("SELECT name FROM users WHERE id = $1 AND role = 'admin' AND active", [staffId]);
  if (staffId !== null && !to) return { ok: false, error: 'Choose an active admin.' };
  const r = await queryOne<{ status: LorStatus }>('UPDATE lor_requests SET handled_by = $2 WHERE id = $1 AND handled_by IS DISTINCT FROM $2::bigint RETURNING status', [id, staffId]);
  if (!r) return { ok: true };
  await log(id, r.status, r.status, adminId, to ? `Now handled by ${to.name}.` : 'Handled by nobody for now.');
  await audit(adminId, 'assign', 'lor_request', id, { to: staffId });
  return { ok: true };
}

/** Soft or printed copy, when the student changes their mind. */
export async function setLorCopy(adminId: number, id: number, copy: 'soft' | 'hard'): Promise<Result> {
  const r = await queryOne<{ status: LorStatus; user_id: string }>('UPDATE lor_requests SET copy = $2 WHERE id = $1 AND copy <> $2 RETURNING status, user_id', [id, copy]);
  if (!r) return { ok: true };
  await log(id, r.status, r.status, adminId, copy === 'hard' ? 'Changed to a printed copy.' : 'Changed to a soft copy.');
  await audit(adminId, 'change_copy', 'lor_request', id, { copy });
  await tellStudents([Number(r.user_id)], { about: `lor-copy-${id}`, cat: 'letter', title: 'Your LoR request is updated', body: copy === 'hard' ? 'You will get a printed copy.' : 'You will get a soft copy to download.', url: '/dashboard/lor' });
  return { ok: true };
}

/** One request with the student's record in that course, for the examiner. */
export async function lorDetail(id: number) {
  const r = await queryOne<{
    id: string; ref: string; user_id: string; batch_id: string; full_name: string; age: number; address: string; map_link: string; phone: string;
    purpose: string; copy: string; status: LorStatus; student_note: string; viva_at: Date | null; viva_min: number | null; zoom_meeting_id: string | null;
    zoom_account_id: string | null; created_at: Date; email: string; account_name: string; course: string; batch: string;
    viva_missed_at: Date | null; viva_missed_note: string;
    enrolled_at: Date | null; expires_at: string | null; other_courses: string; course_id: string; handled_by: string | null;
  }>(
    `SELECT r.id, r.ref, r.user_id, r.batch_id, r.full_name, r.age, r.address, r.map_link, r.phone, r.purpose, r.copy, r.status, r.student_note,
            r.viva_at, r.viva_min, r.zoom_meeting_id, r.zoom_account_id, r.created_at, r.viva_missed_at, r.viva_missed_note, r.handled_by, c.id AS course_id,
            u.email, u.name AS account_name, c.title AS course, b.title AS batch, e.created_at AS enrolled_at,
            to_char(e.expires_at, 'YYYY-MM-DD') AS expires_at,
            (SELECT count(*) FROM enrollments o WHERE o.user_id = r.user_id AND o.batch_id <> r.batch_id) AS other_courses
       FROM lor_requests r JOIN users u ON u.id = r.user_id JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
       LEFT JOIN enrollments e ON e.user_id = r.user_id AND e.batch_id = r.batch_id
      WHERE r.id = $1`,
    [id]
  );
  if (!r) return null;
  const userId = Number(r.user_id), batchId = Number(r.batch_id);
  const IN_BATCH = `JOIN sections x ON x.id = a.section_id AND NOT x.archived JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
                    WHERE s.batch_id = $1 AND NOT a.archived`;
  const rec = await queryOne<{ held: string; attended: string; videos: string; watched: string; exams: string; taken: string }>(
    `SELECT
       (SELECT count(*) FROM activities a JOIN live_classes l ON l.activity_id = a.id ${IN_BATCH} AND l.start_at < now()) AS held,
       (SELECT count(DISTINCT t.activity_id) FROM live_attendance t JOIN activities a ON a.id = t.activity_id ${IN_BATCH} AND t.user_id = $2) AS attended,
       (SELECT count(*) FROM activities a ${IN_BATCH} AND a.kind = 'video' AND a.visible) AS videos,
       (SELECT count(*) FROM watch_progress w JOIN activities a ON a.id = w.activity_id ${IN_BATCH} AND a.kind = 'video' AND w.user_id = $2 AND w.completed) AS watched,
       (SELECT count(*) FROM activities a ${IN_BATCH} AND a.kind = 'exam' AND a.visible) AS exams,
       (SELECT count(DISTINCT t.activity_id) FROM exam_attempts t JOIN activities a ON a.id = t.activity_id ${IN_BATCH} AND t.user_id = $2 AND t.submitted_at IS NOT NULL) AS taken`,
    [batchId, userId]
  );
  const result = await batchResult(batchId).catch(() => null);
  const found = result?.rows.find((x) => x.userId === userId) ?? null;
  const row = found && Object.values(found.marks).some((m) => m !== null) ? found : null; // no marks yet: show nothing, not 0% F
  const history = await query<{ from_status: string; to_status: string; note: string; viva_at: Date | null; created_at: Date; actor: string | null }>(
    `SELECT h.from_status, h.to_status, h.note, h.viva_at, h.created_at, u.name AS actor
       FROM lor_history h LEFT JOIN users u ON u.id = h.actor_id WHERE h.request_id = $1 ORDER BY h.created_at, h.id`,
    [id]
  );
  const dispute = await queryOne<{ reason: string; status: string; reply: string; created_at: Date }>(
    'SELECT reason, status, reply, created_at FROM lor_disputes WHERE request_id = $1',
    [id]
  );
  return {
    id: Number(r.id), ref: r.ref, userId, batchId, courseId: Number(r.course_id), handledBy: r.handled_by === null ? null : Number(r.handled_by), fullName: r.full_name, accountName: r.account_name, email: r.email, age: r.age, address: r.address,
    mapLink: r.map_link, phone: r.phone, purpose: r.purpose, copy: r.copy, status: r.status, note: r.student_note,
    vivaAt: r.viva_at ? new Date(r.viva_at).toISOString() : null, vivaMin: r.viva_min,
    vivaMissedAt: r.viva_missed_at ? new Date(r.viva_missed_at).toISOString() : null, vivaMissedNote: r.viva_missed_note, hasMeeting: !!r.zoom_meeting_id,
    zoomAccount: r.zoom_account_id === null ? null : Number(r.zoom_account_id),
    createdAt: new Date(r.created_at).toISOString(), course: r.course, batch: r.batch,
    enrolledAt: r.enrolled_at ? new Date(r.enrolled_at).toISOString() : null, expiresAt: r.expires_at, firstCourse: Number(r.other_courses) === 0,
    record: {
      held: Number(rec?.held ?? 0), attended: Number(rec?.attended ?? 0), videos: Number(rec?.videos ?? 0), watched: Number(rec?.watched ?? 0),
      exams: Number(rec?.exams ?? 0), taken: Number(rec?.taken ?? 0),
      result: row ? { percent: row.percent, grade: row.grade, position: row.position, passed: row.passed, obtained: row.obtained, total: result!.total, published: !!result?.published } : null,
    },
    history: history.map((h) => ({ from: h.from_status, to: h.to_status, note: h.note, vivaAt: h.viva_at ? new Date(h.viva_at).toISOString() : null, at: new Date(h.created_at).toISOString(), actor: h.actor ?? '' })),
    dispute: dispute ? { reason: dispute.reason, status: dispute.status, reply: dispute.reply, at: new Date(dispute.created_at).toISOString() } : null,
  };
}
export type LorDetail = NonNullable<Awaited<ReturnType<typeof lorDetail>>>;

async function removeMeeting(meetingId: string | null, account: string | null) {
  if (!meetingId) return;
  try {
    const { deleteMeeting } = await import('@/lib/zoom');
    await deleteMeeting(meetingId, account === null ? null : Number(account));
  } catch (e) {
    console.error('LoR viva: Zoom meeting not removed', e); // the request still changes; an unused meeting harms no one
  }
}

/** Sets (or moves) the viva: makes the Zoom meeting just like a class meeting, with a waiting room. */
export async function scheduleViva(adminId: number, id: number, when: string, durationMin: number, account: number | null): Promise<Result> {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(when || ''))) return { ok: false, error: 'Pick the date and time.' };
  const start = new Date(`${when}:00+05:00`);
  if (Number.isNaN(start.getTime()) || start.getTime() < Date.now() - 5 * 60_000) return { ok: false, error: 'Pick a time that has not passed.' };
  if (start.getTime() > Date.now() + 90 * 86400_000) return { ok: false, error: 'Pick a time within the next 90 days.' };
  const dur = Math.round(Number(durationMin));
  if (!Number.isFinite(dur) || dur < 5 || dur > 120) return { ok: false, error: 'Length must be 5 to 120 minutes.' };
  if (account !== null && !(await queryOne('SELECT 1 FROM zoom_accounts WHERE id = $1 AND active', [account]))) return { ok: false, error: 'That Zoom account is not available.' };
  const r = await queryOne<{ status: LorStatus; full_name: string; ref: string; zoom_meeting_id: string | null; zoom_account_id: string | null }>(
    "SELECT status, full_name, ref, zoom_meeting_id, zoom_account_id FROM lor_requests WHERE id = $1 AND status IN ('pending', 'viva')",
    [id]
  );
  if (!r) return { ok: false, error: 'This request is not open any more.' };
  const { zoomConfigured, createMeeting } = await import('@/lib/zoom');
  if (!zoomConfigured()) return { ok: false, error: 'Zoom keys are not set on the server yet.' };
  let meeting;
  try {
    // The meeting opens 15 minutes early, like a class; the waiting room lets the examiner admit the student.
    const linkAt = new Date(start.getTime() - 15 * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    meeting = await createMeeting(`LoR viva · ${r.full_name} · ${r.ref}`.slice(0, 190), linkAt, dur + 15, { account, waitingRoom: true });
  } catch (e) {
    console.error(e);
    return { ok: false, error: 'Zoom did not accept the meeting. Check the Zoom keys and try again.' };
  }
  const done = await queryOne(
    `UPDATE lor_requests SET status = 'viva', viva_at = $2, viva_min = $3, zoom_meeting_id = $4, zoom_account_id = $5, handled_by = COALESCE(handled_by, $6),
            viva_missed_at = NULL, viva_missed_note = '', updated_at = now()
      WHERE id = $1 AND status IN ('pending', 'viva') RETURNING id`,
    [id, start.toISOString(), dur, String(meeting.id), account, adminId]
  );
  if (!done) {
    await removeMeeting(String(meeting.id), account === null ? null : String(account));
    return { ok: false, error: 'This request is not open any more.' };
  }
  await removeMeeting(r.zoom_meeting_id, r.zoom_account_id); // the old meeting, when the viva moved
  await log(id, r.status, 'viva', adminId, r.status === 'viva' ? 'Viva moved.' : '', start.toISOString());
  await audit(adminId, r.status === 'viva' ? 'move_viva' : 'schedule_viva', 'lor_request', id, { at: start.toISOString(), duration: dur, meeting: String(meeting.id), account });
  await mailStudent(id, 'viva');
  return { ok: true };
}

/** Cancels the viva (meeting removed in Zoom), back to "being checked". */
export async function cancelViva(adminId: number, id: number): Promise<Result> {
  const r = await queryOne<{ zoom_meeting_id: string | null; zoom_account_id: string | null }>(
    `UPDATE lor_requests n SET status = 'pending', viva_at = NULL, viva_min = NULL, zoom_meeting_id = NULL, zoom_account_id = NULL, updated_at = now()
       FROM (SELECT id, zoom_meeting_id, zoom_account_id FROM lor_requests WHERE id = $1 AND status = 'viva' FOR UPDATE) o
      WHERE n.id = o.id RETURNING o.zoom_meeting_id, o.zoom_account_id`,
    [id]
  );
  if (!r) return { ok: false, error: 'There is no viva to cancel.' };
  await removeMeeting(r.zoom_meeting_id, r.zoom_account_id);
  await log(id, 'viva', 'pending', adminId, 'Viva cancelled.');
  await audit(adminId, 'cancel_viva', 'lor_request', id, {});
  await mailStudent(id, 'viva_cancelled');
  return { ok: true };
}

/** Approve or reject. A rejection needs a reason, which the student sees. */
export async function decideLor(adminId: number, id: number, approve: boolean, note: string): Promise<Result> {
  const text = cleanLong(note, 1000);
  if (!approve && text.length < 5) return { ok: false, error: 'Write the reason; the student will see it.' };
  const r = await queryOne<{ status: LorStatus; zoom_meeting_id: string | null; zoom_account_id: string | null; viva_at: Date | null }>(
    `UPDATE lor_requests n SET status = $2, student_note = $3, decided_at = now(), handled_by = COALESCE(n.handled_by, $4), updated_at = now()
       FROM (SELECT id, status, zoom_meeting_id, zoom_account_id, viva_at FROM lor_requests WHERE id = $1 AND status IN ('pending', 'viva') FOR UPDATE) o
      WHERE n.id = o.id RETURNING o.status, o.zoom_meeting_id, o.zoom_account_id, o.viva_at`,
    [id, approve ? 'approved' : 'rejected', text, adminId]
  );
  if (!r) return { ok: false, error: 'This request was already decided.' };
  if (r.viva_at && new Date(r.viva_at).getTime() > Date.now()) await removeMeeting(r.zoom_meeting_id, r.zoom_account_id); // viva not needed any more
  await log(id, r.status, approve ? 'approved' : 'rejected', adminId, text);
  await audit(adminId, approve ? 'approve' : 'reject', 'lor_request', id, {});
  await mailStudent(id, approve ? 'approved' : 'rejected');
  return { ok: true };
}

/** Answer a dispute: accept sends the request back to "being checked", decline keeps the rejection. */
export async function answerDispute(adminId: number, id: number, accept: boolean, reply: string): Promise<Result> {
  const text = cleanLong(reply, 1000);
  if (text.length < 5) return { ok: false, error: 'Write a short reply for the student.' };
  if (accept) {
    const clash = await queryOne(
      `SELECT 1 FROM lor_requests o JOIN lor_requests r ON r.id = $1
        WHERE o.user_id = r.user_id AND o.batch_id = r.batch_id AND o.id <> r.id AND o.status IN ('pending', 'viva', 'approved')`,
      [id]
    );
    if (clash) return { ok: false, error: 'The student already has a newer request for this course. Decline this one and handle that request.' };
  }
  const d = await queryOne(
    `UPDATE lor_disputes SET status = $2, reply = $3, resolved_by = $4, resolved_at = now() WHERE request_id = $1 AND status = 'open' RETURNING id`,
    [id, accept ? 'accepted' : 'declined', text, adminId]
  );
  if (!d) return { ok: false, error: 'This dispute was already answered.' };
  if (accept) {
    await query(`UPDATE lor_requests SET status = 'pending', decided_at = NULL, student_note = '', updated_at = now() WHERE id = $1 AND status = 'rejected'`, [id]);
    await log(id, 'rejected', 'pending', adminId, `Dispute accepted: ${text}`);
  } else {
    await log(id, 'rejected', 'rejected', adminId, `Dispute declined: ${text}`);
  }
  await audit(adminId, accept ? 'accept_dispute' : 'decline_dispute', 'lor_request', id, {});
  await mailStudent(id, accept ? 'dispute_accepted' : 'dispute_declined');
  return { ok: true };
}

// ── Emails to the student ───────────────────────────────────────────────────

type MailKind = 'received' | 'viva' | 'viva_cancelled' | 'approved' | 'rejected' | 'dispute_accepted' | 'dispute_declined' | 'letter';

/** The signed letter is ready (called once it is saved). The phone notification is sent by the caller. */
export const mailLetterReady = (id: number) => mailStudent(id, 'letter');

/** Tells the student about each step. A failed email never undoes the change; the dashboard shows it too. */
async function mailStudent(id: number, kind: MailKind) {
  try {
    const r = await queryOne<{ user_id: string; ref: string; full_name: string; email: string; mail_hold: boolean; course: string; viva_at: Date | null; viva_min: number | null; student_note: string; reply: string | null }>(
      `SELECT r.user_id, r.ref, r.full_name, u.email, u.mail_hold, c.title AS course, r.viva_at, r.viva_min, r.student_note, d.reply
         FROM lor_requests r JOIN users u ON u.id = r.user_id JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
         LEFT JOIN lor_disputes d ON d.request_id = r.id WHERE r.id = $1`,
      [id]
    );
    if (!r) return;
    const when = r.viva_at ? formatClassTime(r.viva_at) : '';
    const copy: Record<MailKind, [string, string]> = {
      received: ['We received your LoR request', `Your request for a Letter of Recommendation for ${r.course} has reached us. The faculty will check your record and set a short viva. You will see every step on your LMS dashboard.`],
      viva: ['Your LoR viva is scheduled', `Your viva for ${r.course} is on ${when} (Pakistan time). It is a short talk of 10 to 15 minutes. Please be on time: at your viva time, go to your LMS, open the LoR page and press "Join viva".`],
      viva_cancelled: ['Your LoR viva was cancelled', `The viva for ${r.course} was cancelled. We will set a new time and let you know.`],
      approved: ['Your LoR is approved', `Your Letter of Recommendation for ${r.course} is approved. We are preparing the signed letter; your dashboard will tell you when it is ready.`],
      rejected: ['About your LoR request', `Your request for ${r.course} was not approved.${r.student_note ? ` Reason: ${r.student_note}` : ''} If you think this is a mistake, you can ask us to check again from your LoR page within ${DISPUTE_DAYS} days.`],
      dispute_accepted: ['Your LoR request is being checked again', `We will check your request again.${r.reply ? ` ${r.reply}` : ''} You will see the next step on your dashboard.`],
      dispute_declined: ['Answer to your LoR dispute', `We checked again and the decision stays the same.${r.reply ? ` ${r.reply}` : ''}`],
      letter: ['Your Letter of Recommendation is ready', `Your signed letter for ${r.course} is ready. Open the LoR page in your LMS and download the PDF. It can be downloaded once, so please keep it safe.`],
    };
    const [title, body] = copy[kind];
    // Phone notification first (short; the reason for a refusal stays on the LoR page, not on the lock screen).
    const short: Record<MailKind, string> = {
      received: `Your request for ${r.course} has reached us.`,
      viva: `Viva on ${when} (Pakistan time). Open your LoR page to join.`,
      viva_cancelled: `The viva for ${r.course} was cancelled. A new time will come.`,
      approved: `Your letter for ${r.course} is approved.`,
      rejected: `There is an answer to your LoR request for ${r.course}.`,
      dispute_accepted: `We are checking your LoR request again.`,
      dispute_declined: `There is an answer to your request to check again.`,
      letter: '',
    };
    if (kind !== 'letter') await notify([Number(r.user_id)], { title, body: short[kind], url: `/dashboard/lor?id=${r.ref}`, tag: `lor-${id}` });
    if (!mailConfigured() || r.mail_hold) return;
    const base = await siteUrl();
    const link = `${base}/dashboard/lor?id=${r.ref}`;
    const tone = kind === 'approved' || kind === 'letter' ? 'good' : kind === 'rejected' || kind === 'dispute_declined' ? 'bad' : kind === 'viva_cancelled' ? 'warn' : 'info';
    const status: Record<MailKind, string> = {
      received: 'Being checked', viva: 'Viva set', viva_cancelled: 'Being checked', approved: 'Approved', rejected: 'Not approved',
      dispute_accepted: 'Being checked again', dispute_declined: 'Not approved', letter: 'Letter ready',
    };
    const rows: [string, string][] = [['Course', esc(r.course)], ['Status now', status[kind]]];
    if (kind === 'viva' && when) rows.push(['Viva time (Pakistan)', esc(when)]);
    const html = emailPage(
      base,
      'Letter of Recommendation',
      `${greeting(r.full_name)}
      <h2 style="margin:0 0 4px;font-size:18px;color:#5A1818;">${esc(title)}</h2>
      ${emailNote(esc(body), tone)}
      ${emailCode('Your LoR ID', esc(r.ref), 'To copy it, press and hold the ID, or press the button below: your LoR page has a copy button.')}
      ${emailRows(rows)}
      ${emailButton(link, kind === 'viva' ? 'Join the viva' : kind === 'letter' ? 'Download my letter' : 'Check my LoR status')}
      ${emailSmall('The button opens this request in your LMS with every step. You can also write your LoR ID under "Check your status" there. Please quote it when you contact us.')}`
    );
    const text = `Assalam u alaikum ${r.full_name},\n\n${body}\n\nLoR ID: ${r.ref}\nStatus now: ${status[kind]}\nCheck your status: ${link}\n\nAl Midrar Institute`;
    await sendMail(r.email, `${title} [${r.ref}]`, html, text);
  } catch (e) {
    console.error('LoR email failed', kind, e);
  }
}

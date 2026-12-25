'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { IMAGE_KEY, statFile } from '@/lib/storage';
import { normalizePhone, PHONE_ERROR } from '@/lib/phone';
import { clientIp, hitBoth, waitText } from '@/lib/rateLimit';
import { COUNSELING_STATUS, COUNSELING_TYPES, type CounselingStatus } from '@/lib/counseling';
import type { ActionResult } from './courses';

export type InstructorInput = {
  name: string;
  title: string;
  qualifications: string;
  bio: string;
  imageKey: string | null;
  counsellor: boolean;
  courseIds: number[];
  /** The trainer login this profile belongs to (null = none). */
  userId: number | null;
};

const line = (v: unknown, max: number) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const text = (v: unknown, max: number) => String(v ?? '').trim().replace(/\r\n/g, '\n').slice(0, max);

function refresh() {
  revalidatePath('/admin/website');
  revalidatePath('/');
  revalidatePath('/counseling');
  revalidatePath('/courses/[id]', 'page');
}

export async function saveInstructor(id: number | null, input: InstructorInput): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const name = line(input.name, 80);
  if (!name) return { ok: false, error: 'Write the name (up to 80 characters).' };
  const title = line(input.title, 80);
  const qualifications = text(input.qualifications, 600);
  const bio = text(input.bio, 1200);
  const imageKey = input.imageKey || null;
  if (imageKey && (!IMAGE_KEY.test(imageKey) || (await statFile(imageKey)) === null)) return { ok: false, error: 'Upload the picture again.' };
  const counsellor = Boolean(input.counsellor);
  const wanted = [...new Set((Array.isArray(input.courseIds) ? input.courseIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 60);
  const real = wanted.length
    ? (await query<{ id: string }>('SELECT id FROM courses WHERE id = ANY($1::bigint[]) AND NOT archived', [wanted])).map((r) => Number(r.id))
    : [];
  if (real.length !== wanted.length) return { ok: false, error: 'Pick courses from the list.' };

  const userId = Number(input.userId) || null;
  if (userId) {
    if (!(await queryOne("SELECT 1 FROM users WHERE id = $1 AND role = 'trainer'", [userId]))) return { ok: false, error: 'Pick a trainer login from the list.' };
    const other = await queryOne<{ name: string }>('SELECT name FROM instructors WHERE user_id = $1 AND NOT archived AND id <> $2', [userId, id ?? 0]);
    if (other) return { ok: false, error: `This trainer login already belongs to ${other.name}.` };
  }

  let instructorId = id;
  if (id === null) {
    const row = await queryOne<{ id: string }>(
      `INSERT INTO instructors (name, title, qualifications, bio, image_key, counsellor, created_by, user_id, sort)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE((SELECT MAX(sort) + 1 FROM instructors), 0)) RETURNING id`,
      [name, title, qualifications, bio, imageKey, counsellor, admin.id, userId]
    );
    instructorId = Number(row!.id);
  } else {
    const row = await queryOne(
      `UPDATE instructors SET name = $2, title = $3, qualifications = $4, bio = $5, image_key = $6, counsellor = $7, user_id = $8
        WHERE id = $1 AND NOT archived RETURNING id`,
      [id, name, title, qualifications, bio, imageKey, counsellor, userId]
    );
    if (!row) return { ok: false, error: 'Not found.' };
  }
  await query('UPDATE instructor_courses SET active = false WHERE instructor_id = $1 AND active AND NOT (course_id = ANY($2::bigint[]))', [instructorId, real]);
  if (real.length)
    await query(
      `INSERT INTO instructor_courses (instructor_id, course_id, active) SELECT $1, unnest($2::bigint[]), true
       ON CONFLICT (instructor_id, course_id) DO UPDATE SET active = true`,
      [instructorId, real]
    );
  await audit(admin.id, id === null ? 'create' : 'update', 'instructor', instructorId!, { name, courses: real, trainer: userId });
  refresh();
  return { ok: true, id: instructorId! };
}

export async function setInstructorVisible(id: number, visible: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE instructors SET visible = $2 WHERE id = $1 AND NOT archived RETURNING id', [id, Boolean(visible)]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, visible ? 'show' : 'hide', 'instructor', id);
  refresh();
  return { ok: true };
}

/** The Delete button: gone from the website and the list. The row is kept, so it can be restored. */
export async function archiveInstructor(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE instructors SET archived = true WHERE id = $1 AND NOT archived RETURNING id', [id]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'archive', 'instructor', id);
  refresh();
  return { ok: true };
}

/** Brings a deleted instructor back, hidden or shown as before. */
export async function restoreInstructor(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE instructors SET archived = false WHERE id = $1 AND archived RETURNING id', [id]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'restore', 'instructor', id);
  refresh();
  return { ok: true };
}

export async function moveInstructor(id: number, dir: 'up' | 'down'): Promise<ActionResult> {
  await requireUser('admin');
  const ids = (await query<{ id: string }>('SELECT id FROM instructors WHERE NOT archived ORDER BY sort, id')).map((r) => Number(r.id));
  const i = ids.indexOf(id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  for (let k = 0; k < ids.length; k++) await query('UPDATE instructors SET sort = $2 WHERE id = $1', [ids[k], k]);
  refresh();
  return { ok: true };
}

/**
 * Public: a visitor asks for a counseling appointment. Anyone may send it, so it is checked and limited
 * per IP; nothing is shown back except "received".
 */
export type CounselState = { ok?: boolean; error?: string } | undefined;

export async function requestCounseling(_prev: CounselState, form: FormData): Promise<CounselState> {
  if (String(form.get('website') || '')) return { ok: true }; // hidden field: only bots fill it
  const ip = await clientIp();
  const v = await hitBoth('counselIp', 'counselAll', ip);
  if (!v.ok) return { error: `${waitText(v.retryAfter)} You can also message us on WhatsApp.` };

  const name = line(form.get('name'), 80);
  if (name.length < 2) return { error: 'Write your name.' };
  const phone = normalizePhone(String(form.get('phone') || ''));
  if (!phone) return { error: PHONE_ERROR };
  const email = line(form.get('email'), 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Write a correct email, or leave it empty.' };
  const kind = String(form.get('kind') || '');
  if (!(COUNSELING_TYPES as readonly string[]).includes(kind)) return { error: 'Choose the type of counseling.' };
  const mode = form.get('mode') === 'in_person' ? 'in_person' : 'online';
  const preferred = line(form.get('preferred'), 120);
  const message = text(form.get('message'), 1500);
  let instructorId: number | null = Number(form.get('counsellor')) || null;
  if (instructorId) {
    const ok = await queryOne('SELECT 1 FROM instructors WHERE id = $1 AND counsellor AND visible AND NOT archived', [instructorId]);
    if (!ok) instructorId = null;
  }
  await query(
    `INSERT INTO counseling_requests (name, phone, email, kind, mode, instructor_id, preferred, message)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [name, phone, email, kind, mode, instructorId, preferred, message]
  );
  revalidatePath('/admin/website');
  return { ok: true };
}

/** Admin: mark how far a request has got, with an optional note. */
export async function setCounselingStatus(id: number, status: CounselingStatus, note: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (typeof status !== 'string' || !Object.hasOwn(COUNSELING_STATUS, status)) return { ok: false, error: 'Unknown status.' };
  const row = await queryOne(
    `UPDATE counseling_requests SET status = $2, staff_note = $3, handled_by = $4, updated_at = now() WHERE id = $1 RETURNING id`,
    [id, status, text(note, 1000), admin.id]
  );
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'status', 'counseling_request', id, { status });
  revalidatePath('/admin/website');
  return { ok: true };
}

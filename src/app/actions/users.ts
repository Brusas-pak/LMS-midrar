'use server';

import { normalizePhone, PHONE_ERROR } from '@/lib/phone';
import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { hashPassword, passwordProblem, requireUser, type Role } from '@/lib/auth';
import { esc, mailConfigured, sendMail } from '@/lib/mail';
import { siteUrl } from '@/lib/siteUrl';
import { batchName, tellStudents } from '@/lib/studentUpdates';

const ROLES: Role[] = ['admin', 'trainer', 'student'];

export async function createUser(
  _prev: { error?: string; created?: string } | undefined,
  form: FormData
): Promise<{ error?: string; created?: string }> {
  const admin = await requireUser('admin');
  const name = String(form.get('name') || '').trim();
  const email = String(form.get('email') || '').trim().toLowerCase();
  const phone = normalizePhone(String(form.get('phone') || ''));
  const role = String(form.get('role') || '') as Role;
  const password = String(form.get('password') || '');

  if (!name || !email) return { error: 'Name and email are required.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Email does not look right.' };
  if (!ROLES.includes(role)) return { error: 'Pick a role.' };
  if (phone === null) return { error: PHONE_ERROR };
  if (name.length > 120 || email.length > 200) return { error: 'Name or email is too long.' };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (await queryOne('SELECT 1 FROM users WHERE email = $1', [email])) {
    return { error: 'A user with this email already exists.' };
  }

  const row = await queryOne<{ id: string }>(
    'INSERT INTO users (name, email, phone, role, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [name, email, phone, role, await hashPassword(password)]
  );
  await audit(admin.id, 'create', 'user', Number(row!.id), { email, role });
  revalidatePath('/admin/users');
  return { created: `${name} added as ${role}.` };
}

/** Disable or enable an account. Disabling also signs the user out everywhere. */
export async function setUserActive(userId: number, active: boolean): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireUser('admin');
  if (userId === admin.id && !active) return { ok: false, error: 'You cannot disable your own account.' };
  const row = await queryOne('UPDATE users SET active = $2 WHERE id = $1 RETURNING id', [userId, active]);
  if (!row) return { ok: false, error: 'User not found.' };
  if (!active) await query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  await audit(admin.id, active ? 'enable' : 'disable', 'user', userId);
  revalidatePath('/admin/users');
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true };
}

/** Name, email, phone, city, country and role, from the user's profile page. */
export async function updateUser(
  userId: number,
  _prev: { error?: string; ok?: boolean } | undefined,
  form: FormData
): Promise<{ error?: string; ok?: boolean }> {
  const admin = await requireUser('admin');
  if (!Number.isInteger(userId)) return { error: 'User not found.' };
  const name = String(form.get('name') || '').trim();
  const email = String(form.get('email') || '').trim().toLowerCase();
  const phone = normalizePhone(String(form.get('phone') || ''));
  const city = String(form.get('city') || '').trim();
  const country = String(form.get('country') || '').trim();
  const role = String(form.get('role') || '') as Role;
  if (!name || !email) return { error: 'Name and email are required.' };
  if (name.length > 120 || email.length > 200 || city.length > 80 || country.length > 80) return { error: 'Some text is too long.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Email does not look right.' };
  if (phone === null) return { error: PHONE_ERROR };
  if (!ROLES.includes(role)) return { error: 'Pick a role.' };
  const before = await queryOne<{ role: Role; email: string }>('SELECT role, email FROM users WHERE id = $1', [userId]);
  if (!before) return { error: 'User not found.' };
  if (userId === admin.id && role !== before.role) return { error: 'You cannot change your own role.' };
  if (email !== before.email && (await queryOne('SELECT 1 FROM users WHERE email = $1 AND id <> $2', [email, userId]))) {
    return { error: 'Another user already has this email.' };
  }
  await query('UPDATE users SET name = $2, email = $3, phone = $4, city = $5, country = $6, role = $7, mail_hold = mail_hold AND email = $3 WHERE id = $1', [
    userId, name, email, phone, city, country, role,
  ]);
  // A new role or sign-in email: end their sessions so the change takes effect at once.
  if (role !== before.role || email !== before.email) await query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  await audit(admin.id, 'update', 'user', userId, {
    ...(role !== before.role ? { role: [before.role, role] } : {}),
    ...(email !== before.email ? { email: [before.email, email] } : {}),
  });
  revalidatePath('/admin/users');
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true };
}

/** Admin sets a new password for someone else (they forgot it). Signs them out everywhere. */
export async function setUserPassword(
  userId: number,
  _prev: { error?: string; ok?: boolean } | undefined,
  form: FormData
): Promise<{ error?: string; ok?: boolean }> {
  const admin = await requireUser('admin');
  if (userId === admin.id) return { error: 'Change your own password from your profile.' };
  const password = String(form.get('password') || '');
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  const row = await queryOne('UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id', [userId, await hashPassword(password)]);
  if (!row) return { error: 'User not found.' };
  await query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  await audit(admin.id, 'set-password', 'user', userId);
  return { ok: true };
}

/** Enroll one student in several batches at once (from the student's profile). */
export async function enrollUser(
  userId: number,
  batchIds: number[],
  expires: string
): Promise<{ ok: boolean; error?: string; count?: number }> {
  const admin = await requireUser('admin');
  const ids = [...new Set(batchIds.map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 50);
  if (!ids.length) return { ok: false, error: 'Pick at least one batch.' };
  const exp = expires || null;
  if (exp && !/^\d{4}-\d{2}-\d{2}$/.test(exp)) return { ok: false, error: 'Pick a valid expiry date.' };
  const student = await queryOne<{ role: string; active: boolean }>('SELECT role, active FROM users WHERE id = $1', [userId]);
  if (!student) return { ok: false, error: 'User not found.' };
  if (student.role !== 'student') return { ok: false, error: 'Only students can be enrolled.' };
  const ok = await query<{ id: string }>('SELECT id FROM batches WHERE id = ANY($1::bigint[]) AND NOT archived', [ids]);
  if (ok.length !== ids.length) return { ok: false, error: 'One of these batches is not available.' };
  let added = 0;
  for (const b of ids) {
    const row = await queryOne<{ id: string; created: boolean }>(
      `INSERT INTO enrollments (user_id, batch_id, expires_at, enrolled_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, batch_id) DO UPDATE SET status = 'allowed', expires_at = EXCLUDED.expires_at
       RETURNING id, (xmax = 0) AS created`,
      [userId, b, exp, admin.id]
    );
    if (row!.created) added++;
    await audit(admin.id, row!.created ? 'enroll' : 're-enroll', 'enrollment', Number(row!.id), { userId, batchId: b, expires: exp });
    revalidatePath(`/admin/batches/${b}`);
  }
  await tellStudents([userId], { about: ids.length === 1 ? `course-${ids[0]}` : `courses-${ids[0]}`, cat: 'access', title: added ? 'You are added to a course' : 'Your course is updated',
    body: ids.length === 1 ? await batchName(ids[0]) : `${ids.length} courses. Open My courses to see them.`, url: '/dashboard?view=courses' });
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath('/dashboard');
  return { ok: true, count: ids.length };
}

/**
 * Approve or reject an account made on the sign-up page. Approving lets the student sign in
 * (and emails them when mail is set up); rejecting keeps the record but never lets it in.
 */
export async function setApproval(userId: number, decision: 'approved' | 'rejected'): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireUser('admin');
  if (!Number.isSafeInteger(userId) || userId <= 0 || !['approved', 'rejected'].includes(decision)) return { ok: false, error: 'Unknown account.' };
  const row = await queryOne<{ name: string; email: string }>(
    `UPDATE users SET approval = $2, approved_by = $3, approved_at = now()
      WHERE id = $1 AND approval <> $2 AND role = 'student' RETURNING name, email`,
    [userId, decision, admin.id]
  );
  if (!row) return { ok: false, error: 'Already done, or not a student account.' };
  if (decision === 'rejected') await query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  await audit(admin.id, decision === 'approved' ? 'approve' : 'reject', 'user', userId);
  if (decision === 'approved' && mailConfigured()) {
    const link = `${await siteUrl()}/login`;
    await sendMail(
      row.email,
      'Your Al Midrar LMS account is approved',
      `<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:520px;margin:auto;padding:16px">
  <h2 style="margin:0 0 12px;color:#b45309">Welcome to Al Midrar LMS</h2>
  <p dir="auto">Assalam u alaikum ${esc(row.name)},</p>
  <p>Your account is approved. Sign in with the email and password you chose.</p>
  <p><a href="${esc(link)}" style="display:inline-block;background:#d97706;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Sign in</a></p>
  <p style="color:#6b7280;font-size:12px">Al Midrar Institute</p>
</div>`,
      `Assalam u alaikum ${row.name},\n\nYour Al Midrar LMS account is approved. Sign in: ${link}\n\nAl Midrar Institute`
    ).catch(() => {});
  }
  revalidatePath('/admin/users');
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true };
}

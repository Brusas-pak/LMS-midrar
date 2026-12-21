'use server';

import { normalizePhone, PHONE_ERROR } from '@/lib/phone';
import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { endSession, hashPassword, passwordProblem, requireUser, startSession, verifyPassword } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';

export type ProfileState = { error?: string; ok?: string } | undefined;

/** Name, phone, city and country. The email stays: it is the sign-in, so only the office changes it. */
export async function updateProfile(_prev: ProfileState, form: FormData): Promise<ProfileState> {
  const user = await requireUser();
  const v = await hit('profile', user.id);
  if (!v.ok) return { error: waitText(v.retryAfter) };
  const name = String(form.get('name') || '').trim().replace(/\s+/g, ' ').slice(0, 100);
  const phone = normalizePhone(String(form.get('phone') || ''));
  const city = String(form.get('city') || '').trim().slice(0, 60);
  const country = String(form.get('country') || '').trim().slice(0, 60);
  if (name.length < 2) return { error: 'Write your full name.' };
  if (phone === null) return { error: PHONE_ERROR };
  await query('UPDATE users SET name = $1, phone = $2, city = $3, country = $4 WHERE id = $5', [name, phone, city, country, user.id]);
  await audit(user.id, 'update_profile', 'user', user.id, {});
  revalidatePath('/dashboard', 'layout');
  return { ok: 'Saved.' };
}

/** Needs the current password. Signs out every other device. */
export async function changePassword(_prev: ProfileState, form: FormData): Promise<ProfileState> {
  const user = await requireUser();
  // Students ask the office instead (password_requests); only staff change their own here.
  if (user.role === 'student') return { error: 'Ask the office for a new password from your profile.' };
  const v = await hit('profile', user.id);
  if (!v.ok) return { error: waitText(v.retryAfter) };
  const current = String(form.get('current') || '');
  const next = String(form.get('password') || '');
  if (next !== String(form.get('confirm') || '')) return { error: 'The two new passwords are not the same.' };
  const problem = passwordProblem(next);
  if (problem) return { error: problem };
  const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (!row || !(await verifyPassword(current, row.password_hash))) return { error: 'Your current password is wrong.' };
  if (next === current) return { error: 'Choose a new password, not the one you have now.' };
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(next), user.id]);
  await endSession();
  await query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
  await startSession(user.id, { kind: 'password_changed' });
  await audit(user.id, 'change_password', 'user', user.id, {});
  return { ok: 'Password changed. Other devices are signed out.' };
}

'use server';

import { normalizePhone, PHONE_ERROR } from '@/lib/phone';
import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { hashPassword, passwordProblem, requireUser, type Role } from '@/lib/auth';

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
  return { ok: true };
}

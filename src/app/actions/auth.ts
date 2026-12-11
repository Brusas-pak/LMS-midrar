'use server';

import { redirect } from 'next/navigation';
import { audit, queryOne } from '@/lib/db';
import {
  endSession,
  hasAnyAdmin,
  hashPassword,
  homeFor,
  passwordProblem,
  startSession,
  verifyPassword,
  type Role,
} from '@/lib/auth';

export type FormState = { error?: string } | undefined;

// Simple per-email brake on wrong passwords (in memory, per server process).
const failures = new Map<string, { count: number; until: number }>();

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!email || !password) return { error: 'Enter your email and password.' };

  const f = failures.get(email);
  if (f && f.count >= 5 && Date.now() < f.until) {
    return { error: 'Too many wrong attempts. Wait 10 minutes and try again.' };
  }

  const user = await queryOne<{ id: string; role: Role; password_hash: string; active: boolean }>(
    'SELECT id, role, password_hash, active FROM users WHERE email = $1',
    [email]
  );
  const ok = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !ok) {
    const n = (f?.count ?? 0) + 1;
    failures.set(email, { count: n, until: Date.now() + 10 * 60_000 });
    return { error: 'Email or password is wrong.' };
  }
  if (!user.active) return { error: 'This account is disabled. Contact Al Midrar support.' };

  failures.delete(email);
  await startSession(Number(user.id));
  redirect(homeFor(user.role));
}

export async function logout() {
  await endSession();
  redirect('/login');
}

/** Creates the very first admin. Refuses once any admin exists. */
export async function setupFirstAdmin(_prev: FormState, form: FormData): Promise<FormState> {
  if (await hasAnyAdmin()) return { error: 'An admin already exists. Please sign in.' };

  const name = String(form.get('name') || '').trim();
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!name || !email) return { error: 'Name and email are required.' };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };

  const row = await queryOne<{ id: string }>(
    `INSERT INTO users (name, email, role, password_hash) VALUES ($1, $2, 'admin', $3) RETURNING id`,
    [name, email, await hashPassword(password)]
  );
  const id = Number(row!.id);
  await audit(id, 'create', 'user', id, { role: 'admin', firstAdmin: true });
  await startSession(id);
  redirect('/admin/courses');
}

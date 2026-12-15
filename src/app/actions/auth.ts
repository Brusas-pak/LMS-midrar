'use server';

import { redirect } from 'next/navigation';
import crypto from 'node:crypto';
import { audit, queryOne } from '@/lib/db';
import { blocked, clientIp, hit, reset, waitText } from '@/lib/rateLimit';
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

function safeEqual(a: string, b: string) {
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

export type FormState = { error?: string } | undefined;

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!email || !password) return { error: 'Enter your email and password.' };

  // Brakes on wrong passwords, kept in the database: per email, and per IP when we sit behind our own proxy.
  const ip = await clientIp();
  const stop = (await blocked('loginEmail', email)).ok === false || (ip && (await blocked('loginIp', ip)).ok === false);
  if (stop) return { error: 'Too many wrong attempts. Wait 10 minutes and try again.' };

  const user = await queryOne<{ id: string; role: Role; password_hash: string; active: boolean }>(
    'SELECT id, role, password_hash, active FROM users WHERE email = $1',
    [email]
  );
  const ok = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !ok) {
    await hit('loginEmail', email);
    if (ip) await hit('loginIp', ip);
    return { error: 'Email or password is wrong.' };
  }
  if (!user.active) return { error: 'This account is disabled. Contact Al Midrar support.' };

  await reset('loginEmail', email);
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
  const ip = await clientIp();
  const v = await hit('setup', ip ?? 'all');
  if (!v.ok) return { error: waitText(v.retryAfter) };

  // On a site anyone can reach, only someone holding SETUP_CODE (set in the host's env) may create the first admin.
  const code = process.env.SETUP_CODE?.trim();
  if (process.env.VERCEL && !code) return { error: 'Set SETUP_CODE on the server first.' };
  if (code && !safeEqual(String(form.get('code') || '').trim(), code)) return { error: 'The setup code is wrong.' };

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

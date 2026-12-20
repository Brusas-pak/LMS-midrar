import 'server-only';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { query, queryOne } from '@/lib/db';

export type Role = 'admin' | 'trainer' | 'student';
export interface CurrentUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  /** A short version of the profile photo (changes when it changes), or null when there is none. */
  photo: string | null;
  /** The super admin: the only one who may manage Zoom accounts (behind a second password). */
  superAdmin: boolean;
}

export const SESSION_COOKIE = 'lms_session';
const SESSION_DAYS = 30;
const scrypt = promisify(crypto.scrypt) as (pw: string, salt: string, len: number) => Promise<Buffer>;

// ── Passwords (scrypt, built into Node) ──────────────────────────────────────

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, salt, hex] = stored.split(':');
  if (kind !== 'scrypt' || !salt || !hex) return false;
  const key = await scrypt(password, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  return expected.length === key.length && crypto.timingSafeEqual(expected, key);
}

export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return 'Password needs letters and numbers.';
  return null;
}

// ── Sessions: random token in an httpOnly cookie, only its hash in the DB ───

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export async function startSession(userId: number) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    hashToken(token),
    userId,
    expires.toISOString(),
  ]);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  jar.delete(SESSION_COOKIE);
}

/** The signed-in, active and approved user, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await queryOne<{ id: string; name: string; email: string; role: Role; photo_key: string | null; super_admin: boolean }>(
    `SELECT u.id, u.name, u.email, u.role, u.photo_key, u.super_admin
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active AND u.approval = 'approved'`,
    [hashToken(token)]
  );
  if (!row) return null;
  const { photo_key, super_admin, ...rest } = row;
  return { ...rest, id: Number(row.id), photo: photoVersion(photo_key), superAdmin: row.role === 'admin' && super_admin === true };
}

/** The part of a photo key used to refresh cached copies; never the storage path itself. */
export const photoVersion = (key: string | null) => (key ? key.slice(-12, -4).replace(/[^0-9a-f]/g, '') || null : null);

/** Use at the top of every protected page and server action. */
export async function requireUser(...roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (roles.length && !roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}

export function homeFor(role: Role): string {
  return role === 'student' ? '/dashboard' : '/admin';
}

export async function hasAnyAdmin(): Promise<boolean> {
  return (await queryOne("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1")) !== null;
}

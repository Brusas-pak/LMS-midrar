import 'server-only';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { query, queryOne } from '@/lib/db';
import { clientIp } from '@/lib/rateLimit';
import { deviceId, logSecurity, requestInfo, type SecurityKind } from '@/lib/securityLog';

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

export async function startSession(userId: number, opts: { kind?: SecurityKind; client?: string; email?: string } = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  const dev = await deviceId(true);
  const { ip, info } = await requestInfo(opts.client);
  const seen = dev ? await queryOne("SELECT 1 FROM security_log WHERE user_id = $1 AND device_id = $2 AND kind IN ('login', 'login_new_device') LIMIT 1", [userId, dev]) : null;
  await query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, device_id, info, last_seen, last_ip) VALUES ($1, $2, $3, $4, $5::text::jsonb, now(), $6)`,
    [hashToken(token), userId, expires.toISOString(), dev, JSON.stringify(info), ip]
  );
  const kind = opts.kind ?? (seen ? 'login' : 'login_new_device');
  await logSecurity(kind === 'login' && !seen ? 'login_new_device' : kind, { userId, email: opts.email, ip, deviceId: dev, info });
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
  if (token) {
    const row = await queryOne<{ user_id: string }>('DELETE FROM sessions WHERE token_hash = $1 RETURNING user_id', [hashToken(token)]);
    if (row) {
      const { ip, info } = await requestInfo();
      await logSecurity('logout', { userId: Number(row.user_id), ip, deviceId: await deviceId(), info: { os: info.os, browser: info.browser, kind: info.kind, city: info.city, country: info.country } });
    }
  }
  jar.delete(SESSION_COOKIE);
}

/** Every 5 minutes: when the session was last used and from which IP; a changed IP is logged. */
async function touchSession(sid: number, userId: number, lastIp: string) {
  try {
    const ip = (await clientIp()) ?? '';
    // Many requests of one page arrive together: only the one whose update wins writes the log line.
    const won = await query(
      `UPDATE sessions SET last_seen = now(), last_ip = CASE WHEN $2 = '' THEN last_ip ELSE $2 END
        WHERE id = $1 AND (last_seen IS NULL OR last_seen < now() - interval '5 minutes') RETURNING id`,
      [sid, ip]
    );
    if (won.length && ip && lastIp && ip !== lastIp) {
      const { info } = await requestInfo();
      await logSecurity('ip_change', { userId, ip, deviceId: await deviceId(), info: { from: lastIp, os: info.os, browser: info.browser, city: info.city, country: info.country } });
    }
  } catch {}
}

/** The signed-in, active and approved user, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? userOf(token) : null;
}

/** Asked once while one page is drawn (its menu, header and content all need it). Never kept longer than that page. */
const userOf = cache(async (token: string): Promise<CurrentUser | null> => {
  const row = await queryOne<{ id: string; name: string; email: string; role: Role; photo_key: string | null; super_admin: boolean; sid: string; stale: boolean; last_ip: string }>(
    `SELECT u.id, u.name, u.email, u.role, u.photo_key, u.super_admin, s.id AS sid, s.last_ip,
            (s.last_seen IS NULL OR s.last_seen < now() - interval '5 minutes') AS stale
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active AND u.approval = 'approved'`,
    [hashToken(token)]
  );
  if (!row) return null;
  if (row.stale) await touchSession(Number(row.sid), Number(row.id), row.last_ip);
  const rest = { id: row.id, name: row.name, email: row.email, role: row.role };
  const { photo_key, super_admin } = row;
  return { ...rest, id: Number(row.id), photo: photoVersion(photo_key), superAdmin: row.role === 'admin' && super_admin === true };
});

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

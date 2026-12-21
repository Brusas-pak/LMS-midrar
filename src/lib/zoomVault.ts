import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { audit, query, queryOne } from '@/lib/db';
import { getCurrentUser, hashPassword, passwordProblem, verifyPassword, type CurrentUser } from '@/lib/auth';
import { blocked, hit, reset, waitText } from '@/lib/rateLimit';

/**
 * The Zoom accounts page: only the super admin, and only after a second password of its own
 * (not the sign-in password). Opening it gives a 15-minute pass in an httpOnly cookie that is
 * signed with the server's DATA_KEY and the current vault password, so changing that password
 * ends every pass at once. Wrong passwords are limited (5 per 15 minutes) and every try is logged.
 */
const COOKIE = 'lms_zoom_vault';
const PATH = '/admin/zoom';
const MINUTES = 15;

type Vault = { hash?: string };

async function vault(): Promise<Vault> {
  return (await queryOne<{ value: Vault }>("SELECT value FROM app_settings WHERE key = 'zoom_vault'"))?.value ?? {};
}

function signKey(hash: string): Buffer | null {
  const raw = (process.env.DATA_KEY || '').trim();
  if (raw.length < 32) return null;
  return crypto.createHash('sha256').update(`zoom-vault|${raw}|${hash}`).digest();
}

const sign = (k: Buffer, body: string) => crypto.createHmac('sha256', k).update(body).digest('base64url');

export async function vaultHasPassword() {
  return !!(await vault()).hash;
}

/** Minutes left on this super admin's pass, or 0 when the page is locked for them. */
export async function vaultMinutesLeft(user: CurrentUser | null): Promise<number> {
  if (!user?.superAdmin) return 0;
  const { hash } = await vault();
  const k = hash ? signKey(hash) : null;
  const raw = (await cookies()).get(COOKIE)?.value ?? '';
  const [uid, exp, mac] = raw.split('.');
  if (!k || !uid || !exp || !mac || Number(uid) !== user.id) return 0;
  const good = sign(k, `${uid}.${exp}`);
  if (good.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(mac))) return 0;
  const left = Number(exp) - Date.now();
  return left > 0 ? Math.ceil(left / 60_000) : 0;
}

/** For Zoom account actions: the super admin with an open pass, else null. */
export async function vaultUser(): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  return user && (await vaultMinutesLeft(user)) > 0 ? user : null;
}

async function givePass(userId: number, hash: string) {
  const k = signKey(hash);
  if (!k) return;
  const exp = Date.now() + MINUTES * 60_000;
  const body = `${userId}.${exp}`;
  (await cookies()).set(COOKIE, `${body}.${sign(k, body)}`, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: PATH,
    maxAge: MINUTES * 60,
  });
}

export async function lockVault() {
  (await cookies()).set(COOKIE, '', { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: PATH, maxAge: 0 });
}

type Result = { ok: true } | { ok: false; error: string };

/** First time, or a change while the page is open. Must differ from the sign-in password. */
export async function setVaultPassword(user: CurrentUser, password: string, again: string): Promise<Result> {
  if (!user.superAdmin) return { ok: false, error: 'Only the super admin can do this.' };
  if (!signKey('x')) return { ok: false, error: 'DATA_KEY is not set on the server.' };
  const v = await vault();
  if (v.hash && (await vaultMinutesLeft(user)) === 0) return { ok: false, error: 'Open the page with the current password first.' };
  const pw = String(password ?? '');
  if (pw !== String(again ?? '')) return { ok: false, error: 'The two passwords are not the same.' };
  if (pw.length < 10) return { ok: false, error: 'Use at least 10 characters.' };
  const problem = passwordProblem(pw);
  if (problem) return { ok: false, error: problem };
  const me = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (me && (await verifyPassword(pw, me.password_hash))) return { ok: false, error: 'Use a different password from your sign-in password.' };
  const hash = await hashPassword(pw);
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('zoom_vault', $1::text::jsonb, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify({ hash }), user.id]
  );
  await audit(user.id, 'update', 'setting', null, { zoomVault: v.hash ? 'password changed' : 'password set' });
  await givePass(user.id, hash);
  return { ok: true };
}

export async function unlockVault(user: CurrentUser, password: string): Promise<Result> {
  if (!user.superAdmin) return { ok: false, error: 'Only the super admin can open this page.' };
  const wait = await blocked('zoomVault', user.id);
  if (!wait.ok) return { ok: false, error: `Too many wrong passwords. Try again ${waitText(wait.retryAfter)}.` };
  const { hash } = await vault();
  if (!hash) return { ok: false, error: 'Set the password first.' };
  if (!(await verifyPassword(String(password ?? ''), hash))) {
    await hit('zoomVault', user.id);
    await audit(user.id, 'denied', 'setting', null, { zoomVault: 'wrong password' });
    return { ok: false, error: 'Wrong password.' };
  }
  await reset('zoomVault', user.id);
  await audit(user.id, 'open', 'setting', null, { zoomVault: 'opened' });
  await givePass(user.id, hash);
  return { ok: true };
}

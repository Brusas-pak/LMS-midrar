'use server';

import { revalidatePath } from 'next/cache';
import { query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { blocked, hit, reset, waitText } from '@/lib/rateLimit';
import { verifyPassword } from '@/lib/auth';
import { loadDevices, type DeviceView } from '@/lib/userDevices';
import { deviceId, logSecurity, requestInfo } from '@/lib/securityLog';

type R = { ok: true } | { ok: false; error: string };

/**
 * Signs a user out of one device (sessionId) or all of them (null). Admins may do this for students
 * and trainers; an admin's devices can be signed out only by the super admin or by that admin.
 */
export async function signOutDevice(userId: number, sessionId: number | null): Promise<R> {
  const me = await requireUser('admin');
  if (!Number.isInteger(userId) || userId <= 0 || (sessionId !== null && (!Number.isInteger(sessionId) || sessionId <= 0))) return { ok: false, error: 'Bad request.' };
  const v = await hit('profile', me.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const target = await queryOne<{ role: string; super_admin: boolean }>('SELECT role, super_admin FROM users WHERE id = $1', [userId]);
  if (!target) return { ok: false, error: 'User not found.' };
  if (target.role === 'admin' && userId !== me.id && !me.superAdmin) return { ok: false, error: 'Only the super admin can sign out another admin.' };
  const gone = await query<{ id: string; device_id: string; info: Record<string, unknown> }>(
    sessionId === null
      ? 'DELETE FROM sessions WHERE user_id = $1 RETURNING id, device_id, info'
      : 'DELETE FROM sessions WHERE user_id = $1 AND id = $2 RETURNING id, device_id, info',
    sessionId === null ? [userId] : [userId, sessionId]
  );
  const { ip } = await requestInfo();
  const mine = await deviceId();
  for (const s of gone)
    await logSecurity('signed_out_by_admin', { userId, byUser: me.id, ip, deviceId: s.device_id, info: { os: s.info?.os, browser: s.info?.browser, kind: s.info?.kind, adminDevice: mine } });
  revalidatePath(`/admin/users/${userId}`);
  return gone.length ? { ok: true } : { ok: false, error: 'That device was already signed out.' };
}

/**
 * Shows a user's devices only after the admin types their own sign-in password again. Nothing is kept:
 * the list lives in that page only, so leaving the page locks it again. Wrong passwords: 5 per 15 minutes.
 */
export async function revealDevices(userId: number, password: string): Promise<{ ok: true; view: DeviceView } | { ok: false; error: string }> {
  const me = await requireUser('admin');
  if (!Number.isInteger(userId) || userId <= 0) return { ok: false, error: 'Bad request.' };
  const wait = await blocked('revealPw', me.id);
  if (!wait.ok) return { ok: false, error: `Too many wrong passwords. ${waitText(wait.retryAfter)}` };
  const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [me.id]);
  const { ip, info } = await requestInfo();
  if (!row || !(await verifyPassword(String(password ?? ''), row.password_hash))) {
    await hit('revealPw', me.id);
    await logSecurity('reveal_wrong', { userId: me.id, ip, deviceId: await deviceId(), info: { target: userId, os: info.os, browser: info.browser } });
    return { ok: false, error: 'Wrong password.' };
  }
  await reset('revealPw', me.id);
  await logSecurity('devices_viewed', { userId, byUser: me.id, ip, deviceId: await deviceId(), info: { os: info.os, browser: info.browser } });
  return { ok: true, view: await loadDevices(userId, await deviceId()) };
}

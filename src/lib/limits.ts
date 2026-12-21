import 'server-only';
import { audit, query, queryOne } from '@/lib/db';

/** How many devices a student may be signed in on at once (the super admin can change it, 1 to 5). */
export async function loginDeviceLimit(): Promise<number> {
  const r = await queryOne<{ n: string | null }>("SELECT value->>'loginDevices' AS n FROM app_settings WHERE key = 'limits'");
  const n = Number(r?.n);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 2;
}

export async function setLoginDeviceLimit(adminId: number, n: number) {
  await query(
    `INSERT INTO app_settings (key, value) VALUES ('limits', jsonb_build_object('loginDevices', $1::int))
     ON CONFLICT (key) DO UPDATE SET value = app_settings.value || jsonb_build_object('loginDevices', $1::int)`,
    [n]
  );
  await audit(adminId, 'update', 'setting', null, { loginDevices: n });
}

/**
 * Before a student signs in: the same browser signing in again replaces its old session; otherwise, at the
 * limit the sign-in is refused (sign out on another device first, or the office signs one out).
 */
export async function studentLoginAllowed(userId: number, device: string): Promise<boolean> {
  if (device) await query('DELETE FROM sessions WHERE user_id = $1 AND device_id = $2', [userId, device]);
  const r = await queryOne<{ n: string }>('SELECT count(*)::text AS n FROM sessions WHERE user_id = $1 AND expires_at > now()', [userId]);
  return Number(r?.n ?? 0) < (await loginDeviceLimit());
}

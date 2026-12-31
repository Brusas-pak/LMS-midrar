import 'server-only';
import { audit, query, queryOne } from '@/lib/db';
import { OUR_APP, type DeviceInfo } from '@/lib/deviceInfo';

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
 * Our app on the same phone model counts as the same phone even when its cookies are gone (Zoom's screens used to
 * wipe them). A made-up device gains nothing by this: it takes the old session's place, it never adds one.
 */
export async function studentLoginAllowed(userId: number, device: string, info: Pick<DeviceInfo, 'ua' | 'model'>): Promise<boolean> {
  if (device) await query('DELETE FROM sessions WHERE user_id = $1 AND device_id = $2', [userId, device]);
  if (info.model && OUR_APP.test(info.ua)) {
    await query("DELETE FROM sessions WHERE user_id = $1 AND info->>'model' = $2 AND info->>'ua' LIKE '%AlMidrarApp%'", [userId, info.model]);
  }
  const r = await queryOne<{ n: string }>('SELECT count(*)::text AS n FROM sessions WHERE user_id = $1 AND expires_at > now()', [userId]);
  return Number(r?.n ?? 0) < (await loginDeviceLimit());
}

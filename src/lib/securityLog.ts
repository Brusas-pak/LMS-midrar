import 'server-only';
import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { query } from '@/lib/db';
import { clientIp } from '@/lib/rateLimit';
import { cleanClient, parseDevice, type DeviceInfo } from '@/lib/deviceInfo';

/**
 * Who signed in from where. Each browser gets a random device id (httpOnly cookie, 2 years) so the same
 * phone or computer is recognised on its next sign-in; it identifies nothing outside this site.
 * Place comes only from the hosting network's headers (Vercel) and is approximate (city level).
 */
export const DEVICE_COOKIE = 'lms_device';
const DEVICE_RE = /^[A-Za-z0-9_-]{22}$/;

export type SecurityKind =
  | 'login'
  | 'login_new_device'
  | 'login_failed'
  | 'login_blocked'
  | 'logout'
  | 'signed_out_by_admin'
  | 'password_changed'
  | 'ip_change'
  | 'vault_wrong'
  | 'room_open'
  | 'room_export'
  | 'devices_viewed'
  | 'reveal_wrong'
  | 'two_step_on'
  | 'two_step_wrong'
  | 'two_step_reset'
  | 'backup_code_used';

/** The device id from the cookie; makes one when `make` is set (only in actions and route handlers). */
export async function deviceId(make = false): Promise<string> {
  const jar = await cookies();
  const have = jar.get(DEVICE_COOKIE)?.value ?? '';
  if (DEVICE_RE.test(have)) return have;
  if (!make) return '';
  const id = crypto.randomBytes(16).toString('base64url');
  jar.set(DEVICE_COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 2 * 365 * 86400 });
  return id;
}

const onVercel = () => process.env.VERCEL === '1';

/** Everything we can honestly know about this request's device and network. */
export async function requestInfo(clientExtras?: string): Promise<{ ip: string; info: DeviceInfo }> {
  const h = await headers();
  const ua = (h.get('user-agent') ?? '').slice(0, 400);
  const dev = parseDevice(ua, {
    platform: h.get('sec-ch-ua-platform'),
    platformVersion: h.get('sec-ch-ua-platform-version'),
    mobile: h.get('sec-ch-ua-mobile'),
    model: h.get('sec-ch-ua-model'),
  });
  const geo = (name: string) => {
    if (!onVercel()) return undefined;
    const v = h.get(name);
    if (!v) return undefined;
    try {
      return decodeURIComponent(v).slice(0, 60);
    } catch {
      return v.slice(0, 60);
    }
  };
  const info: DeviceInfo = {
    ...dev,
    country: geo('x-vercel-ip-country'),
    region: geo('x-vercel-ip-country-region'),
    city: geo('x-vercel-ip-city'),
    postal: geo('x-vercel-ip-postal-code'),
    lat: geo('x-vercel-ip-latitude'),
    lon: geo('x-vercel-ip-longitude'),
    netTz: geo('x-vercel-ip-timezone'),
    ...(clientExtras ? cleanClient(clientExtras) : {}),
    ua,
  };
  if (!info.lang) info.lang = (h.get('accept-language') ?? '').split(',')[0]?.slice(0, 20) || undefined;
  for (const k of Object.keys(info) as (keyof DeviceInfo)[]) if (info[k] === undefined) delete info[k];
  return { ip: (await clientIp()) ?? '', info };
}

/** Adds one row to the security log. Never throws: logging must not stop a sign-in. */
export async function logSecurity(
  kind: SecurityKind,
  p: { userId?: number | null; email?: string; byUser?: number | null; ip?: string; deviceId?: string; info?: Partial<DeviceInfo> | Record<string, unknown> }
) {
  try {
    await query(
      `INSERT INTO security_log (kind, user_id, email, by_user, ip, device_id, info) VALUES ($1, $2, $3, $4, $5, $6, $7::text::jsonb)`,
      [kind, p.userId ?? null, (p.email ?? '').slice(0, 120), p.byUser ?? null, (p.ip ?? '').slice(0, 64), (p.deviceId ?? '').slice(0, 40), JSON.stringify(p.info ?? {})]
    );
  } catch (e) {
    console.error('security log failed', e instanceof Error ? e.message : e);
  }
}

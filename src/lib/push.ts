import 'server-only';
import webpush from 'web-push';
import { query } from '@/lib/db';
import { fcmConfigured, FCM_TOKEN, sendFcm } from '@/lib/fcm';

/**
 * Phone notifications (web push), free: VAPID keys made by the web-push library, kept in the server env
 * (NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT). Without them everything here is a no-op.
 *
 * Security:
 * - The server sends to a device's endpoint URL, so only known push services are accepted (no request to
 *   any other address can be planted through a subscription).
 * - A notification only opens a page of this site (a path starting with "/").
 * - Texts are short and hold no marks or private details beyond what the dashboard shows the student.
 */
export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim());
}
export const anyPush = () => pushConfigured() || fcmConfigured();

let ready = false;
function setup() {
  if (!ready) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT?.trim() || 'mailto:info@almidrar.com',
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim(),
      process.env.VAPID_PRIVATE_KEY!.trim()
    );
    ready = true;
  }
}

/** Chrome/Edge/Samsung (FCM), Safari/iPhone (Apple), Firefox (Mozilla), old Edge (Windows). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Checks a subscription from the browser. Returns null when anything looks wrong. */
export function cleanSubscription(raw: unknown): PushSub | null {
  const r = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!r || typeof r.endpoint !== 'string' || r.endpoint.length > 1000) return null;
  let url: URL;
  try {
    url = new URL(r.endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port || url.username || !PUSH_HOSTS.some((h) => h.test(url.hostname))) return null;
  const p256dh = r.keys?.p256dh;
  const auth = r.keys?.auth;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) return null;
  if (!B64URL.test(p256dh) || !B64URL.test(auth)) return null;
  return { endpoint: url.toString(), keys: { p256dh, auth } };
}

export async function saveSubscription(userId: number, sub: PushSub, device: string, deviceId: string) {
  // An endpoint belongs to one browser: if another account signed in there before, it now belongs to this one.
  await query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, device, device_id) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = $1, p256dh = $3, auth = $4, device = $5, device_id = $6, disabled = false`,
    [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, device.slice(0, 200), deviceId.slice(0, 64)]
  );
}

/** The Android app's Firebase token for this device. Returns true when it is new here (or was off / someone else's). */
export async function saveAppToken(userId: number, token: string, deviceId: string): Promise<boolean> {
  if (!FCM_TOKEN.test(token)) return false;
  const endpoint = `fcm:${token}`;
  const before = await query<{ user_id: string; disabled: boolean; device_id: string }>('SELECT user_id, disabled, device_id FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
  await query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, device, device_id, kind) VALUES ($1, $2, '-', '-', 'Android app', $3, 'app')
     ON CONFLICT (endpoint) DO UPDATE SET user_id = $1, device_id = $3, disabled = false`,
    [userId, endpoint, deviceId.slice(0, 64)]
  );
  const b = before[0];
  return !b || b.disabled || Number(b.user_id) !== userId || b.device_id !== deviceId;
}

/** Switches a device off (on sign-out or when the student turns notifications off). Only their own. */
export async function disableSubscription(userId: number, endpoint: string) {
  await query('UPDATE push_subscriptions SET disabled = true WHERE user_id = $1 AND endpoint = $2', [userId, endpoint.slice(0, 1000)]);
}

export type PushMessage = { title: string; body: string; url: string; tag?: string };

/**
 * Sends to every device of these people. Never throws: a failed push never undoes the action that
 * caused it (the dashboard and email still tell the student). Devices the push service has forgotten
 * (404/410) are switched off.
 */
export async function notify(userIds: number[], msg: PushMessage) {
  if (!anyPush() || !userIds.length) return;
  try {
    const url = msg.url.startsWith('/') && !msg.url.startsWith('//') ? msg.url : '/dashboard';
    const payload = JSON.stringify({ title: msg.title.slice(0, 80), body: msg.body.slice(0, 180), url, tag: msg.tag?.slice(0, 60) });
    const kinds = [...(pushConfigured() ? ['web'] : []), ...(fcmConfigured() ? ['app'] : [])];
    if (kinds.includes('web')) setup();
    const subs = await query<{ id: string; endpoint: string; p256dh: string; auth: string; kind: string }>(
      // Only devices where the person is signed in now (signed out on a shared phone = no more pushes there).
      `SELECT p.id, p.endpoint, p.p256dh, p.auth, p.kind FROM push_subscriptions p
        WHERE p.user_id = ANY($1::bigint[]) AND NOT p.disabled AND p.device_id <> '' AND p.kind = ANY($2::text[])
          AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = p.user_id AND s.device_id = p.device_id AND s.expires_at > now())
        LIMIT 2000`,
      [userIds, kinds]
    );
    const tag = msg.tag?.slice(0, 60);
    await Promise.all(
      subs.map(async (s) => {
        try {
          if (s.kind === 'app') {
            const r = await sendFcm(s.endpoint.slice(4), { title: msg.title.slice(0, 80), body: msg.body.slice(0, 180), url, tag });
            if (r === 'ok') await query('UPDATE push_subscriptions SET last_ok_at = now() WHERE id = $1', [s.id]);
            else if (r === 'gone') await query('UPDATE push_subscriptions SET disabled = true WHERE id = $1', [s.id]);
            return;
          }
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600, timeout: 8000 });
          await query('UPDATE push_subscriptions SET last_ok_at = now() WHERE id = $1', [s.id]);
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await query('UPDATE push_subscriptions SET disabled = true WHERE id = $1', [s.id]);
          else console.error('push failed', code ?? (e as Error).message);
        }
      })
    );
  } catch (e) {
    console.error('notify', e);
  }
}

/** SQL (push_subscriptions p): the person is signed in on that device now, so it can be sent to. */
export const DEVICE_ON = `NOT p.disabled AND p.device_id <> '' AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = p.user_id AND s.device_id = p.device_id AND s.expires_at > now())`;

/**
 * Like notify, but each person gets a given reminder (key) only once. `keep`: someone signed out everywhere is not
 * marked as told, so the background reminder with the same key reaches them after they sign in.
 */
export async function notifyOnce(userIds: number[], key: string, msg: PushMessage, keep = false) {
  if (!anyPush() || !userIds.length) return;
  const fresh = await query<{ user_id: string }>(
    `INSERT INTO push_sent (user_id, key) SELECT u, $2 FROM unnest($1::bigint[]) AS u${keep ? ` WHERE EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u AND ${DEVICE_ON})` : ''}
     ON CONFLICT DO NOTHING RETURNING user_id`,
    [userIds, key.slice(0, 100)]
  );
  await notify(fresh.map((r) => Number(r.user_id)), { ...msg, tag: msg.tag ?? key });
}

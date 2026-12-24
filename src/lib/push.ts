import 'server-only';
import webpush from 'web-push';
import { query } from '@/lib/db';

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
  if (!pushConfigured() || !userIds.length) return;
  try {
    setup();
    const url = msg.url.startsWith('/') && !msg.url.startsWith('//') ? msg.url : '/dashboard';
    const payload = JSON.stringify({ title: msg.title.slice(0, 80), body: msg.body.slice(0, 180), url, tag: msg.tag?.slice(0, 60) });
    const subs = await query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
      // Only devices where the person is signed in now (signed out on a shared phone = no more pushes there).
      `SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subscriptions p
        WHERE p.user_id = ANY($1::bigint[]) AND NOT p.disabled AND p.device_id <> ''
          AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = p.user_id AND s.device_id = p.device_id AND s.expires_at > now())
        LIMIT 2000`,
      [userIds]
    );
    await Promise.all(
      subs.map(async (s) => {
        try {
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

/** Like notify, but each person gets a given reminder (key) only once. */
export async function notifyOnce(userIds: number[], key: string, msg: PushMessage) {
  if (!pushConfigured() || !userIds.length) return;
  const fresh = await query<{ user_id: string }>(
    `INSERT INTO push_sent (user_id, key) SELECT u, $2 FROM unnest($1::bigint[]) AS u
     ON CONFLICT DO NOTHING RETURNING user_id`,
    [userIds, key.slice(0, 100)]
  );
  await notify(fresh.map((r) => Number(r.user_id)), { ...msg, tag: msg.tag ?? key });
}

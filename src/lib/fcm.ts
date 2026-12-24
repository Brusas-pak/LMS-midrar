import 'server-only';
import { createSign } from 'node:crypto';

/**
 * Notifications to the Android app, through Firebase Cloud Messaging (HTTP v1), free.
 * FCM_SERVICE_ACCOUNT holds the Firebase service-account JSON (as is, or base64) in the server env only;
 * without it everything here is a no-op. No library: a short-lived OAuth token is signed here with node:crypto.
 *
 * Security: the key never leaves the server; messages go only to Google's FCM address; the text is the
 * same short reminder the dashboard shows, and a tap opens only a page of this site (a path starting with "/").
 */
type Account = { client_email: string; private_key: string; project_id: string };

let account: Account | null | undefined;
function getAccount(): Account | null {
  if (account !== undefined) return account;
  account = null;
  try {
    const raw = process.env.FCM_SERVICE_ACCOUNT?.trim();
    if (raw) {
      const j = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')) as Partial<Account>;
      if (typeof j.client_email === 'string' && typeof j.private_key === 'string' && typeof j.project_id === 'string' && /^[a-z0-9-]{4,40}$/.test(j.project_id))
        account = { client_email: j.client_email, private_key: j.private_key, project_id: j.project_id };
    }
  } catch {
    account = null;
  }
  return account;
}

export const fcmConfigured = () => getAccount() !== null;

let cached: { value: string; until: number } | null = null;
async function accessToken(a: Account): Promise<string> {
  if (cached && cached.until > Date.now() + 60_000) return cached.value;
  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: a.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = createSign('RSA-SHA256').update(unsigned).sign(a.private_key).toString('base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
    signal: AbortSignal.timeout(8000),
  });
  const j = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!res.ok || !j?.access_token) throw new Error(`fcm auth ${res.status}`);
  cached = { value: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return cached.value;
}

/** An app's FCM token as the app reports it. */
export const FCM_TOKEN = /^[A-Za-z0-9_:-]{20,900}$/;

/** 'gone' = the app was removed or the token replaced: that device is switched off. */
export async function sendFcm(token: string, msg: { title: string; body: string; url: string; tag?: string }): Promise<'ok' | 'gone' | 'error'> {
  const a = getAccount();
  if (!a || !FCM_TOKEN.test(token)) return 'error';
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken(a)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: msg.title, body: msg.body },
        data: { url: msg.url },
        android: { priority: 'high', ttl: '21600s', notification: { tag: msg.tag, color: '#F48A33', sound: 'default', default_sound: true, default_vibrate_timings: true, notification_priority: 'PRIORITY_HIGH' } },
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (res.ok) return 'ok';
  const text = await res.text().catch(() => '');
  if (res.status === 404 || /UNREGISTERED|not a valid FCM registration token/.test(text)) return 'gone';
  console.error('fcm send', res.status, text.slice(0, 200).replace(/[A-Za-z0-9_:-]{60,}/g, '…'));
  return 'error';
}

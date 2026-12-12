import 'server-only';
import crypto from 'node:crypto';

/**
 * Zoom, two apps:
 * - Server-to-Server OAuth (ZOOM_S2S_*): create meetings and read them (start link for the host).
 * - Meeting SDK (ZOOM_SDK_*): signs a short JWT so a student joins inside our page.
 * Keys live only in env (.env.local / the server's env), never in the database or the browser.
 */

const env = (k: string) => (process.env[k] || '').trim();

export function zoomConfigured() {
  return Boolean(
    env('ZOOM_S2S_ACCOUNT_ID') && env('ZOOM_S2S_CLIENT_ID') && env('ZOOM_S2S_CLIENT_SECRET') &&
      env('ZOOM_SDK_CLIENT_ID') && env('ZOOM_SDK_CLIENT_SECRET')
  );
}

const g = globalThis as unknown as { __zoomToken?: { value: string; until: number } };

async function accessToken(): Promise<string> {
  if (g.__zoomToken && g.__zoomToken.until > Date.now() + 60_000) return g.__zoomToken.value;
  const basic = Buffer.from(`${env('ZOOM_S2S_CLIENT_ID')}:${env('ZOOM_S2S_CLIENT_SECRET')}`).toString('base64');
  const q = new URLSearchParams({ grant_type: 'account_credentials', account_id: env('ZOOM_S2S_ACCOUNT_ID') });
  const res = await fetch(`https://zoom.us/oauth/token?${q}`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}` },
    cache: 'no-store',
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; reason?: string };
  if (!res.ok || !j.access_token) throw new Error(`Zoom sign-in failed (${res.status}) ${j.reason ?? ''}`.trim());
  g.__zoomToken = { value: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.zoom.us/v2${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const j = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(`Zoom ${method} ${path} failed (${res.status}) ${j.message ?? ''}`.trim());
  return j;
}

export type ZoomMeeting = { id: number; password?: string; start_url: string; join_url: string; status?: string };

/** Schedules a meeting on the account owner's Zoom. startAt is an ISO time. */
export function createMeeting(topic: string, startAt: string, durationMin: number) {
  return api<ZoomMeeting>('POST', '/users/me/meetings', {
    topic,
    type: 2,
    start_time: startAt,
    duration: durationMin,
    timezone: 'Asia/Karachi',
    settings: {
      join_before_host: false,
      waiting_room: false,
      mute_upon_entry: true,
      host_video: true,
      participant_video: false,
      approval_type: 2,
      auto_recording: 'none', // phase 4 turns on cloud recording (needs a Pro account)
    },
  });
}

/** Fresh meeting details; start_url is only valid for about two hours, so it is never stored. */
export function getMeeting(meetingId: string) {
  return api<ZoomMeeting>('GET', `/meetings/${encodeURIComponent(meetingId)}`);
}

/** Host key (ZAK) of the account owner, so staff can start the class as host inside our page. Needs scope user:read:token:admin. */
export async function hostZak() {
  try {
    return (await api<{ token: string }>('GET', '/users/me/token?type=zak')).token;
  } catch {
    g.__zoomToken = undefined; // a scope added in Zoom only shows up in a fresh token
    return (await api<{ token: string }>('GET', '/users/me/token?type=zak')).token;
  }
}

const b64url = (v: string | Buffer) => Buffer.from(v).toString('base64url');

/** Meeting SDK join signature (HS256 JWT). role 0 = participant. Valid two hours. */
export function sdkSignature(meetingNumber: string, role: 0 | 1 = 0) {
  const iat = Math.floor(Date.now() / 1000) - 30;
  const exp = iat + 2 * 60 * 60;
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({ appKey: env('ZOOM_SDK_CLIENT_ID'), sdkKey: env('ZOOM_SDK_CLIENT_ID'), mn: meetingNumber, role, iat, exp, tokenExp: exp, video_webrtc_mode: 1 })
  );
  const sig = crypto.createHmac('sha256', env('ZOOM_SDK_CLIENT_SECRET')).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

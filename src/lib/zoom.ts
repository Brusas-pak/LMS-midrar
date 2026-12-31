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

/** Which Zoom account: null = the main one in env, a number = a row of zoom_accounts. */
export type ZoomAccount = number | null;
type Creds = { accountId: string; clientId: string; secret: string };

const g = globalThis as unknown as { __zoomTokens?: Map<string, { value: string; until: number }> };
const tokens = (g.__zoomTokens ??= new Map());

async function credsFor(account: ZoomAccount): Promise<Creds> {
  if (account === null) return { accountId: env('ZOOM_S2S_ACCOUNT_ID'), clientId: env('ZOOM_S2S_CLIENT_ID'), secret: env('ZOOM_S2S_CLIENT_SECRET') };
  const { queryOne } = await import('@/lib/db');
  const { open } = await import('@/lib/secretBox');
  const row = await queryOne<{ account_id: string; client_id: string; secret_enc: string }>(
    'SELECT account_id, client_id, secret_enc FROM zoom_accounts WHERE id = $1',
    [account]
  );
  if (!row) throw new Error('Zoom account not found.');
  return { accountId: row.account_id, clientId: row.client_id, secret: open(row.secret_enc) };
}

/** Checks a new account's keys by asking Zoom for a token (nothing is stored). */
export async function testCreds(c: Creds) {
  await fetchToken(c);
}

async function fetchToken(c: Creds) {
  const basic = Buffer.from(`${c.clientId}:${c.secret}`).toString('base64');
  const q = new URLSearchParams({ grant_type: 'account_credentials', account_id: c.accountId });
  const res = await fetch(`https://zoom.us/oauth/token?${q}`, { method: 'POST', headers: { Authorization: `Basic ${basic}` }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; reason?: string };
  if (!res.ok || !j.access_token) throw new Error(`Zoom sign-in failed (${res.status}) ${j.reason ?? ''}`.trim());
  return { value: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
}

async function accessToken(account: ZoomAccount): Promise<string> {
  const k = String(account ?? 'main');
  const t = tokens.get(k);
  if (t && t.until > Date.now() + 60_000) return t.value;
  const fresh = await fetchToken(await credsFor(account));
  tokens.set(k, fresh);
  return fresh.value;
}

async function api<T>(method: string, path: string, body?: unknown, account: ZoomAccount = null, retried = false): Promise<T> {
  const res = await fetch(`https://api.zoom.us/v2${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(account)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    // A Zoom that does not answer must not hold a page or the reminders. Longer for changes: they may have been made.
    signal: AbortSignal.timeout(method === 'GET' ? 8000 : 20_000),
  });
  if (res.status === 204) return {} as T;
  const j = (await res.json().catch(() => ({}))) as T & { message?: string };
  // A scope added in Zoom only shows up in a fresh token: get one and try once more.
  if (!res.ok && !retried && /scopes/i.test(String(j.message ?? ''))) {
    tokens.delete(String(account ?? 'main'));
    return api<T>(method, path, body, account, true);
  }
  if (!res.ok) throw Object.assign(new Error(`Zoom ${method} ${path} failed (${res.status}) ${j.message ?? ''}`.trim()), { status: res.status });
  return j;
}

export type ZoomMeeting = { id: number; password?: string; start_url: string; join_url: string; status?: string };

/** Schedules a meeting on the chosen account. startAt is an ISO time. Cloud recording needs a paid Zoom plan. */
export function createMeeting(topic: string, startAt: string, durationMin: number, opts: { account?: ZoomAccount; record?: boolean; waitingRoom?: boolean } = {}) {
  return api<ZoomMeeting>(
    'POST',
    '/users/me/meetings',
    {
      topic,
      type: 2,
      start_time: startAt,
      duration: durationMin,
      timezone: 'Asia/Karachi',
      settings: {
        join_before_host: false,
        waiting_room: !!opts.waitingRoom,
        mute_upon_entry: true,
        host_video: true,
        participant_video: false,
        approval_type: 2,
        auto_recording: opts.record ? 'cloud' : 'none',
      },
    },
    opts.account ?? null
  );
}

/** Fresh meeting details; start_url is only valid for about two hours, so it is never stored. */
export function getMeeting(meetingId: string, account: ZoomAccount = null) {
  return api<ZoomMeeting>('GET', `/meetings/${encodeURIComponent(meetingId)}`, undefined, account);
}

/** Changes the topic, time or length of a meeting in Zoom. */
export function updateMeeting(meetingId: string, topic: string, startAt: string, durationMin: number, account: ZoomAccount = null) {
  return api<Record<string, never>>(
    'PATCH',
    `/meetings/${encodeURIComponent(meetingId)}`,
    { topic, start_time: startAt, duration: durationMin, timezone: 'Asia/Karachi' },
    account
  );
}

/** True when Zoom says the meeting does not exist (deleted in Zoom). */
export function isMissingMeeting(e: unknown) {
  return (e as { status?: number })?.status === 404;
}

/** Deletes the meeting in Zoom. A meeting Zoom no longer has counts as deleted. */
export async function deleteMeeting(meetingId: string, account: ZoomAccount = null) {
  try {
    await api('DELETE', `/meetings/${encodeURIComponent(meetingId)}?schedule_for_reminder=false`, undefined, account);
  } catch (e) {
    if ((e as { status?: number }).status === 404) return;
    throw e;
  }
}

export type ZoomRecording = { share_url?: string; password?: string; recording_files?: { file_type?: string; status?: string }[] };

/** The cloud recording of a meeting, or null while Zoom has none (yet). */
export async function getRecording(meetingId: string, account: ZoomAccount = null): Promise<ZoomRecording | null> {
  try {
    const r = await api<ZoomRecording>('GET', `/meetings/${encodeURIComponent(meetingId)}/recordings`, undefined, account);
    const ready = r.recording_files?.some((f) => f.file_type === 'MP4' && f.status === 'completed');
    return ready && r.share_url ? r : null;
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null;
    throw e;
  }
}

/** Host key (ZAK) of the account owner, so staff can start the class as host inside our page. Needs scope user:read:token:admin. */
export async function hostZak(account: ZoomAccount = null) {
  try {
    return (await api<{ token: string }>('GET', '/users/me/token?type=zak', undefined, account)).token;
  } catch {
    tokens.delete(String(account ?? 'main')); // a scope added in Zoom only shows up in a fresh token
    return (await api<{ token: string }>('GET', '/users/me/token?type=zak', undefined, account)).token;
  }
}

const b64url = (v: string | Buffer) => Buffer.from(v).toString('base64url');

/**
 * A one-time mark that a person in the meeting is staff (Zoom shows it to the host's page as customerKey, max 36
 * letters). The host's page checks it with us before making anyone co-host, so a student cannot claim to be staff.
 */
const mark = (who: 'staff' | 'student', activityId: number, nonce: string) => crypto.createHmac('sha256', env('ZOOM_SDK_CLIENT_SECRET')).update(`${who}:${activityId}:${nonce}`).digest('hex').slice(0, 22);
export function staffKey(activityId: number) {
  const nonce = crypto.randomBytes(6).toString('hex');
  return `s${nonce}${mark('staff', activityId, nonce)}`;
}
/** The same for a student the server lets in: whoever has no mark came with a Zoom link, not through the LMS. */
export function studentKey(activityId: number) {
  const nonce = crypto.randomBytes(6).toString('hex');
  return `u${nonce}${mark('student', activityId, nonce)}`;
}
function isMark(who: 'staff' | 'student', activityId: number, key: unknown) {
  if (typeof key !== 'string' || !/^[su][0-9a-f]{34}$/.test(key) || key[0] !== (who === 'staff' ? 's' : 'u') || !env('ZOOM_SDK_CLIENT_SECRET')) return false;
  return crypto.timingSafeEqual(Buffer.from(mark(who, activityId, key.slice(1, 13))), Buffer.from(key.slice(13)));
}
export const isStaffKey = (activityId: number, key: unknown) => isMark('staff', activityId, key);
export const isStudentKey = (activityId: number, key: unknown) => isMark('student', activityId, key);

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

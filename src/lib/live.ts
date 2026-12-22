import 'server-only';
import { query, queryOne } from '@/lib/db';
import { getMeeting, zoomConfigured } from '@/lib/zoom';

export type LiveClass = { zoom_meeting_id: string; zoom_passcode: string; start_at: Date | string; duration_min: number; zoom_account: number | null; lead_min: number };

/** When students may join: the Zoom meeting's own start, `lead` minutes before the class time. */
export const opensAt = (startAt: Date | string, lead = 15) => new Date(new Date(startAt).getTime() - lead * 60_000);

/** Students may join from the meeting's start (`lead` minutes before the class) until 30 minutes after the end. */
export function liveState(startAt: Date | string, durationMin: number, now = Date.now(), lead = 15) {
  const start = new Date(startAt).getTime();
  const end = start + durationMin * 60_000;
  if (now < start - lead * 60_000) return 'upcoming' as const;
  if (now > end + 30 * 60_000) return 'ended' as const;
  return 'open' as const;
}

/** A class can run late: while Zoom says it is on, it stays joinable up to 4 hours after the planned end. */
const OVERRUN_MS = 4 * 60 * 60_000;

/** Could this class be on air right now (so it is worth asking Zoom)? */
function mayBeOnAir(startAt: Date | string, durationMin: number, now = Date.now(), lead = 15) {
  const start = new Date(startAt).getTime();
  return now >= start - lead * 60_000 && now <= start + durationMin * 60_000 + OVERRUN_MS;
}

const g = globalThis as unknown as { __zoomStatus?: Map<string, { started: boolean; at: number }> };
const statusCache = (g.__zoomStatus ??= new Map());

/** Forget the cached answer (the teacher just started or left from the portal). */
export function forgetStatus(meetingId: string) {
  statusCache.delete(meetingId);
}

/** Staff opened the class as host from the portal (or the Zoom app via our start link). */
export async function markHost(activityId: number, on: boolean) {
  const r = await queryOne<{ zoom_meeting_id: string }>(
    on
      ? 'UPDATE live_classes SET host_started_at = now(), host_left_at = NULL WHERE activity_id = $1 RETURNING zoom_meeting_id'
      : 'UPDATE live_classes SET host_left_at = now() WHERE activity_id = $1 AND host_started_at IS NOT NULL RETURNING zoom_meeting_id',
    [activityId]
  );
  if (r) forgetStatus(r.zoom_meeting_id);
}

/**
 * Has the teacher started? Zoom's meeting status can lag behind, so our own signal counts too: the
 * teacher started from the portal and has not left from it (until 30 minutes after the planned end).
 * Cached 20 s per meeting.
 */
async function zoomStarted(meetingId: string, account: number | null): Promise<boolean> {
  const hit = statusCache.get(meetingId);
  if (hit && Date.now() - hit.at < 20_000) return hit.started;
  let started = false;
  const ours = await query<{ on: boolean }>(
    `SELECT (host_started_at > now() - interval '6 hours'
             AND (host_left_at IS NULL OR host_left_at < host_started_at)
             AND now() < start_at + (duration_min + 30) * interval '1 minute') AS on
       FROM live_classes WHERE zoom_meeting_id = $1`,
    [meetingId]
  );
  started = ours.some((r) => r.on);
  try {
    if (!started) started = zoomConfigured() && (await getMeeting(meetingId, account)).status === 'started';
  } catch (e) {
    // Next stopped this render (prerender finished) and cancelled the Zoom call: not a real error.
    // Hand it back to React and do not cache "not started" from a cancelled call.
    if ((e as { digest?: string })?.digest === 'HANGING_PROMISE_REJECTION') throw e;
    console.error(e);
  }
  statusCache.set(meetingId, { started, at: Date.now() });
  return started;
}

export type ClassStatus = 'live' | 'waiting' | 'upcoming' | 'ended';

/**
 * live     = the teacher has started it in Zoom (shows LIVE NOW)
 * waiting  = inside the join window but not started yet (join opens, "waiting for teacher")
 * upcoming / ended = outside the window and not running.
 */
const leadCache = new Map<string, { lead: number; at: number }>();

/** The class's lead time (15 or 30 minutes), cached a minute per meeting. */
async function leadOf(meetingId: string): Promise<number> {
  const c = leadCache.get(meetingId);
  if (c && Date.now() - c.at < 60_000) return c.lead;
  const r = await queryOne<{ lead_min: number }>('SELECT lead_min FROM live_classes WHERE zoom_meeting_id = $1 LIMIT 1', [meetingId]);
  const lead = Number(r?.lead_min ?? 15);
  leadCache.set(meetingId, { lead, at: Date.now() });
  return lead;
}

/** Before the meeting's start nothing opens, even if the teacher started Zoom early. */
export async function classStatus(startAt: Date | string, durationMin: number, meetingId: string, account: number | null = null): Promise<ClassStatus> {
  const lead = await leadOf(meetingId);
  const started = mayBeOnAir(startAt, durationMin, Date.now(), lead) ? await zoomStarted(meetingId, account) : false;
  if (started) return 'live';
  const w = liveState(startAt, durationMin, Date.now(), lead);
  return w === 'open' ? 'waiting' : w;
}

export const canJoin = (s: ClassStatus) => s === 'live' || s === 'waiting';

export async function getLiveClass(activityId: number): Promise<LiveClass | null> {
  const r = await queryOne<Omit<LiveClass, 'zoom_account'> & { zoom_account_id: string | null }>(
    'SELECT zoom_meeting_id, zoom_passcode, start_at, duration_min, zoom_account_id, lead_min FROM live_classes WHERE activity_id = $1',
    [activityId]
  );
  if (!r) return null;
  const { zoom_account_id, ...rest } = r;
  return { ...rest, lead_min: Number(rest.lead_min ?? 15), zoom_account: zoom_account_id === null ? null : Number(zoom_account_id) };
}

/** "Sat 13 Dec, 7:30 pm" in Pakistan time. */
export function formatClassTime(d: Date | string) {
  return new Date(d).toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

import 'server-only';
import { after } from 'next/server';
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

/** A host inside the meeting in the portal reports every 25 seconds (a page in the background about once a minute). */
const HOST_SEEN = `interval '90 seconds'`;

/**
 * on: a host's page says "I am inside the meeting" (on entering, then every 25 seconds). off: that page left.
 * Opening a start link does not count: the person may never start the class in the Zoom app.
 */
export async function markHost(activityId: number, on: boolean) {
  const r = await queryOne<{ zoom_meeting_id: string; fresh: boolean }>(
    on
      ? `UPDATE live_classes
            SET host_started_at = CASE WHEN host_left_at IS NULL AND host_seen_at > now() - ${HOST_SEEN} THEN COALESCE(host_started_at, now()) ELSE now() END,
                host_seen_at = now(), on_air_at = now(), host_left_at = NULL
          WHERE activity_id = $1 RETURNING zoom_meeting_id, host_started_at = now() AS fresh`
      : 'UPDATE live_classes SET host_left_at = now() WHERE activity_id = $1 AND host_started_at IS NOT NULL RETURNING zoom_meeting_id, true AS fresh',
    [activityId]
  );
  if (r?.fresh) forgetStatus(r.zoom_meeting_id);
}

/**
 * Is the class really on? Zoom's meeting status decides. It can lag a little, so a host who is inside the
 * meeting in the portal right now counts too (seen in the last 90 seconds and not left).
 * Cached per meeting: 10 s while on, 8 s while not, so students get in, and "Live now" goes away, soon after the teacher starts or ends.
 */
async function zoomStarted(meetingId: string, account: number | null): Promise<boolean> {
  const hit = statusCache.get(meetingId);
  if (hit && Date.now() - hit.at < (hit.started ? 10_000 : 8_000)) return hit.started;
  let started = false;
  const ours = await query<{ on: boolean }>(
    `SELECT COALESCE(host_seen_at > now() - ${HOST_SEEN} AND (host_left_at IS NULL OR host_left_at < host_seen_at), false) AS on
       FROM live_classes WHERE zoom_meeting_id = $1`,
    [meetingId]
  );
  started = ours.some((r) => r.on);
  try {
    if (!started) {
      started = zoomConfigured() && (await getMeeting(meetingId, account)).status === 'started';
      // Taught from Zoom Workplace: remembered (once a minute), so its end is known too.
      if (started) await query("UPDATE live_classes SET on_air_at = now() WHERE zoom_meeting_id = $1 AND (on_air_at IS NULL OR on_air_at < now() - interval '1 minute')", [meetingId]);
    }
  } catch (e) {
    // Next stopped this render (prerender finished) and cancelled the Zoom call: not a real error.
    // Hand it back to React and do not cache "not started" from a cancelled call.
    if ((e as { digest?: string })?.digest === 'HANGING_PROMISE_REJECTION') throw e;
    console.error(e);
    // Zoom did not answer: keep its last answer for a few minutes instead of closing a running class.
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit.started;
  }
  statusCache.set(meetingId, { started, at: Date.now() });
  return started;
}

/** A page waits this long for Zoom (its servers are in America), then shows the last known answer. */
const PAGE_WAIT_MS = 400;

/**
 * The same question for a page that only shows a class among other things. The last answer is used at once (an "on" for
 * 20 seconds, a "not on" for a minute) and Zoom is asked behind the page. A page that shows the class keeps asking by
 * itself (LiveWatch), so a teacher's start or end is on the screen seconds later. Joining always asks properly.
 */
async function zoomStartedForPage(meetingId: string, account: number | null): Promise<boolean> {
  const hit = statusCache.get(meetingId);
  const age = hit ? Date.now() - hit.at : Infinity;
  const asking = zoomStarted(meetingId, account);
  asking.catch(() => {});
  // Keeps the server awake until Zoom has answered, so the next page has it.
  try {
    after(() => asking.then(() => {}, () => {}));
  } catch {
    // outside a request (scripts)
  }
  if (hit && age < (hit.started ? 20_000 : 60_000)) return hit.started;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((r) => (timer = setTimeout(() => r(hit !== undefined && age < 5 * 60_000 && hit.started), PAGE_WAIT_MS)));
  try {
    return await Promise.race([asking, late]);
  } finally {
    clearTimeout(timer);
  }
}

export type ClassStatus = 'live' | 'waiting' | 'upcoming' | 'ended';

/**
 * live     = the teacher has started it in Zoom (shows LIVE NOW)
 * waiting  = inside the join window but not started yet (join opens, "waiting for teacher")
 * ended    = it was on after its start time and is off now, or its window has passed. If the teacher starts again it is live again.
 * upcoming = before the window.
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
export async function classStatus(startAt: Date | string, durationMin: number, meetingId: string, account: number | null = null, forPage = false): Promise<ClassStatus> {
  const lead = await leadOf(meetingId);
  const started = mayBeOnAir(startAt, durationMin, Date.now(), lead) ? await (forPage ? zoomStartedForPage : zoomStarted)(meetingId, account) : false;
  if (started) return 'live';
  const w = liveState(startAt, durationMin, Date.now(), lead);
  if (w !== 'open') return w;
  // Its planned time is over and Zoom is not on: nobody is waiting for it any more (if it starts after all, it is live again).
  if (Date.now() > new Date(startAt).getTime() + durationMin * 60_000) return 'ended';
  const was = await queryOne<{ over: boolean }>('SELECT COALESCE(on_air_at >= start_at, false) AS over FROM live_classes WHERE zoom_meeting_id = $1 LIMIT 1', [meetingId]);
  return was?.over ? 'ended' : 'waiting';
}

/** Inside its window a class may still start, or start again after an end. */
export const mayStart = (c: LiveClass) => liveState(c.start_at, c.duration_min, Date.now(), c.lead_min) === 'open';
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

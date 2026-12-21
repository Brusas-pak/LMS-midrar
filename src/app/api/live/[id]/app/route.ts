import { getCurrentUser } from '@/lib/auth';
import { deviceId, requestInfo } from '@/lib/securityLog';
import { deviceLine } from '@/lib/deviceInfo';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { query } from '@/lib/db';
import { classStatus, getLiveClass, markHost } from '@/lib/live';
import { getMeeting, isMissingMeeting } from '@/lib/zoom';
import { claimDevice, cleanDevice } from '@/lib/liveDevice';

/**
 * Opens the class in the Zoom Workplace app. Same rules as joining in the page: students only once
 * the teacher has started. A student's join is counted (time in the app cannot be measured).
 * Staff get our start link, which Zoom opens in the app as host.
 */
export async function POST(request: Request, ctx: RouteContext<'/api/live/[id]/app'>) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: 'Sign in first.' }, { status: 401 });
  {
    const v = await hit('liveJoin', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }
  const id = Number((await ctx.params).id);
  const item = await openableActivity(user, id);
  const live = item?.kind === 'live' ? await getLiveClass(id) : null;
  if (!live) return Response.json({ ok: false, error: 'Class not found.' }, { status: 404 });

  // Staff: Zoom's own start link (fresh each time); Zoom opens it in the app as host.
  if (user.role !== 'student') {
    try {
      const m = await getMeeting(live.zoom_meeting_id, live.zoom_account);
      await markHost(id, true);
      return Response.json({ ok: true, url: m.start_url }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (e) {
      console.error(e);
      const error = isMissingMeeting(e)
        ? 'This meeting was deleted in Zoom. Edit the class and press Save: a new Zoom meeting is made for it.'
        : 'Zoom did not answer. Try again in a minute.';
      return Response.json({ ok: false, error }, { status: 502 });
    }
  }

  const state = await classStatus(live.start_at, live.duration_min, live.zoom_meeting_id, live.zoom_account);
  if (state !== 'live') {
    const error = state === 'waiting' ? 'The teacher has not started the class yet.' : state === 'upcoming' ? 'The class has not opened yet.' : 'This class has ended.';
    return Response.json({ ok: false, error, status: state }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as { device?: unknown; takeover?: unknown };
  const device = cleanDevice(body.device);
  if (!device) return Response.json({ ok: false, error: 'Reload the page and try again.' }, { status: 400 });
  const claim = await claimDevice(user.id, id, device, 'app', body.takeover === true);
  if (!claim.ok) return Response.json({ ok: false, error: claim.error, busy: !!claim.busy }, { status: 409 });
  // One "joined in the app" row per student per class (a second click does not add another).
  await query(
    `INSERT INTO live_attendance (user_id, activity_id, device_id, device)
     SELECT $1, $2, $3, $4 WHERE NOT EXISTS (SELECT 1 FROM live_attendance WHERE user_id = $1 AND activity_id = $2 AND joined_at > now() - interval '6 hours')`,
    [user.id, id, await deviceId(), `Zoom app · ${deviceLine((await requestInfo()).info)}`.slice(0, 160)]
  );
  const q = new URLSearchParams({ action: 'join', confno: live.zoom_meeting_id, pwd: live.zoom_passcode, uname: user.name });
  return Response.json({ ok: true, url: `zoommtg://zoom.us/join?${q}` }, { headers: { 'Cache-Control': 'private, no-store' } });
}

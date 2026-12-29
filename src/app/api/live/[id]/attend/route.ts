import { getCurrentUser } from '@/lib/auth';
import { deviceId, requestInfo } from '@/lib/securityLog';
import { deviceLine } from '@/lib/deviceInfo';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { queryOne } from '@/lib/db';
import { canJoin, classStatus, getLiveClass, markHost, mayStart } from '@/lib/live';
import { cleanDevice, keepDevice, releaseDevice } from '@/lib/liveDevice';
import { isStaffKey } from '@/lib/zoom';

/**
 * Live attendance from our own page (works on a free Zoom account; Zoom's own report comes later).
 * { op: 'join' } → a new row, returns its id.  { op: 'ping' | 'leave', att } every 10 s and on leaving.
 * Each ping adds the real time since the last one, at most 75 seconds (a phone slows
 * pages behind the home screen to about one ping a minute), so a closed tab stops counting.
 */
export async function POST(request: Request, ctx: RouteContext<'/api/live/[id]/attend'>) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });
  {
    const v = await hit('liveAttend', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }
  const id = Number((await ctx.params).id);
  let body: { op?: unknown; att?: unknown; device?: unknown; key?: unknown };
  try {
    body = JSON.parse(await request.text());
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  if (user.role !== 'student') {
    // The host's page asks whether a person who just joined is really staff, before making them co-host.
    if (body.op === 'staffkey') return Response.json({ ok: Boolean(await openableActivity(user, id)) && isStaffKey(id, body.key) });
    // A host is inside the meeting in the portal (on entering, then every 25 seconds), or has left it: then the class
    // no longer shows as live, unless Zoom says it is still on.
    if ((body.op === 'host' || body.op === 'hostleave') && (await openableActivity(user, id))?.kind === 'live') await markHost(id, body.op === 'host');
    return Response.json({ ok: true });
  }
  const device = cleanDevice(body.device);
  const item = await openableActivity(user, id);
  const live = item?.kind === 'live' ? await getLiveClass(id) : null;
  if (!live) return Response.json({ ok: false }, { status: 404 });
  // Time only counts while the class can be joined (its window, or while Zoom says it is still running).
  if (body.op !== 'leave' && !mayStart(live) && !canJoin(await classStatus(live.start_at, live.duration_min, live.zoom_meeting_id, live.zoom_account))) {
    return Response.json({ ok: false, error: 'Class is not open.' }, { status: 403 });
  }

  if (body.op === 'leave') await releaseDevice(user.id, id, device);
  else if (!(await keepDevice(user.id, id, device))) {
    return Response.json({ ok: false, kicked: true, error: 'This class was opened on another device.' }, { status: 409 });
  }

  if (body.op === 'join') {
    const row = await queryOne<{ id: string }>(
      'INSERT INTO live_attendance (user_id, activity_id, device_id, device) VALUES ($1, $2, $3, $4) RETURNING id',
      [user.id, id, await deviceId(), `In the browser · ${deviceLine((await requestInfo()).info)}`.slice(0, 160)]
    );
    return Response.json({ ok: true, att: Number(row!.id) });
  }
  if (body.op !== 'ping' && body.op !== 'leave') return Response.json({ ok: false }, { status: 400 });
  const att = Number(body.att);
  if (!Number.isSafeInteger(att)) return Response.json({ ok: false }, { status: 400 });
  const row = await queryOne(
    `UPDATE live_attendance
        SET seconds   = seconds + LEAST(75, GREATEST(0, CEIL(EXTRACT(EPOCH FROM now() - last_seen))::int)),
            last_seen = now(),
            left_at   = CASE WHEN $4 THEN now() ELSE left_at END
      WHERE id = $1 AND user_id = $2 AND activity_id = $3 AND left_at IS NULL
      RETURNING 1`,
    [att, user.id, id, body.op === 'leave']
  );
  // gone: that row was closed (e.g. the phone slept); the page starts a new one.
  return Response.json({ ok: Boolean(row), gone: !row });
}

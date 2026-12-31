import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { classStatus, classWithoutStaff, formatClassTime, getLiveClass, opensAt } from '@/lib/live';
import { claimDevice, cleanDevice } from '@/lib/liveDevice';
import { hostZak, sdkSignature, staffKey, studentKey, zoomConfigured } from '@/lib/zoom';

/** Everything the in-page Zoom client needs to join, for a user allowed to open this class now. */
export async function POST(request: Request, ctx: RouteContext<'/api/live/[id]/join'>) {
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
  if (!zoomConfigured()) return Response.json({ ok: false, error: 'Zoom is not set up yet.' }, { status: 503 });

  const state = await classStatus(live.start_at, live.duration_min, live.zoom_meeting_id, live.zoom_account);
  // Students enter Zoom only once the teacher has started it. Joining earlier puts them in Zoom's
  // "waiting for host" room, and Zoom emails the host for every such join.
  if (user.role === 'student' && state !== 'live') {
    const error =
      state === 'waiting' ? 'The teacher has not started the class yet.'
      : state === 'upcoming' ? `The class has not opened yet. Join opens at ${formatClassTime(opensAt(live.start_at, live.lead_min))}.`
      : 'This class has ended.';
    return Response.json({ ok: false, error, status: state }, { status: 403 });
  }
  // The staff has just left and Zoom still says "on" (another student is inside): wait outside. A second teacher who is
  // still in, or one who comes back, reports within seconds, and the page tries again by itself.
  if (user.role === 'student' && (await classWithoutStaff(id, true)))
    return Response.json({ ok: false, error: 'The teacher is not in the class right now.', status: 'waiting' }, { status: 403 });

  // One device per student per class.
  let moved = false;
  if (user.role === 'student') {
    const body = (await request.json().catch(() => ({}))) as { device?: unknown; takeover?: unknown };
    const device = cleanDevice(body.device);
    if (!device) return Response.json({ ok: false, error: 'Reload the page and try again.' }, { status: 400 });
    const claim = await claimDevice(user.id, id, device, 'page', body.takeover === true);
    if (!claim.ok) return Response.json({ ok: false, error: claim.error, busy: !!claim.busy }, { status: 409 });
    moved = !!claim.moved;
  }

  // Admin / trainer start the class as host from our page (needs the Zoom host key). Students are participants.
  let zak = '';
  if (user.role !== 'student') {
    try {
      zak = await hostZak(live.zoom_account);
    } catch (e) {
      console.error(e);
      return Response.json(
        { ok: false, error: 'Zoom did not give the host key. Add the scope user:read:token:admin to the Server-to-Server app.' },
        { status: 502 }
      );
    }
  }

  return Response.json(
    {
      ok: true,
      host: Boolean(zak),
      zak,
      signature: sdkSignature(live.zoom_meeting_id, zak ? 1 : 0),
      sdkKey: (process.env.ZOOM_SDK_CLIENT_ID || '').trim(),
      meetingNumber: live.zoom_meeting_id,
      passWord: live.zoom_passcode,
      title: item?.title ?? '',
      userName: user.name,
      userEmail: user.email,
      customerKey: user.role === 'student' ? studentKey(id) : staffKey(id),
      track: user.role === 'student',
      moved,
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

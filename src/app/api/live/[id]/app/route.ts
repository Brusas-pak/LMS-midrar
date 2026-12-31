import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { getLiveClass, markWorkplace } from '@/lib/live';
import { getMeeting, isMissingMeeting } from '@/lib/zoom';

/**
 * Staff only: our start link, which Zoom opens in the Workplace app as host.
 * Students join inside the LMS (page or phone app) and nowhere else: a Zoom app cannot be closed from
 * here, so with it one student could sit in a class twice and their time could not be counted.
 */
export async function POST(request: Request, ctx: RouteContext<'/api/live/[id]/app'>) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: 'Sign in first.' }, { status: 401 });
  {
    const v = await hit('liveJoin', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }
  if (user.role === 'student') return Response.json({ ok: false, error: 'Classes open inside the LMS now. Reload the page to join.' }, { status: 403 });
  const id = Number((await ctx.params).id);
  const item = await openableActivity(user, id);
  const live = item?.kind === 'live' ? await getLiveClass(id) : null;
  if (!live) return Response.json({ ok: false, error: 'Class not found.' }, { status: 404 });

  // Zoom's own start link (fresh each time); Zoom opens it in the app as host.
  try {
    const m = await getMeeting(live.zoom_meeting_id, live.zoom_account);
    await markWorkplace(id);
    return Response.json({ ok: true, url: m.start_url }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error(e);
    const error = isMissingMeeting(e)
      ? 'This meeting was deleted in Zoom. Edit the class and press Save: a new Zoom meeting is made for it.'
      : 'Zoom did not answer. Try again in a minute.';
    return Response.json({ ok: false, error }, { status: 502 });
  }
}

import { getCurrentUser } from '@/lib/auth';
import { openableActivity } from '@/lib/access';
import { getLiveClass, markWorkplace } from '@/lib/live';
import { getMeeting, isMissingMeeting } from '@/lib/zoom';

/** Admin / trainer: opens the class as host in the Zoom app. The start link is fetched fresh each time. */
export async function GET(_request: Request, ctx: RouteContext<'/api/live/[id]/start'>) {
  const user = await getCurrentUser();
  if (!user) return new Response('Sign in first.', { status: 401 });
  if (user.role === 'student') return new Response('Not allowed.', { status: 403 });
  const id = Number((await ctx.params).id);
  const item = await openableActivity(user, id);
  const live = item?.kind === 'live' ? await getLiveClass(id) : null;
  if (!live) return new Response('Not found.', { status: 404 });
  try {
    const m = await getMeeting(live.zoom_meeting_id, live.zoom_account);
    await markWorkplace(id);
    return Response.redirect(m.start_url, 302);
  } catch (e) {
    console.error(e);
    const text = isMissingMeeting(e)
      ? 'This meeting was deleted in Zoom. Edit the class in the staff panel and press Save: a new Zoom meeting is made for it.'
      : 'Zoom did not answer. Try again in a minute.';
    return new Response(text, { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { classStatus, getLiveClass, mayStart } from '@/lib/live';

/** Is the class on air yet? Polled by the waiting screen, so students enter Zoom only after the teacher starts. */
export async function GET(_request: Request, ctx: RouteContext<'/api/live/[id]/status'>) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });
  {
    const v = await hit('liveStatus', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }
  const id = Number((await ctx.params).id);
  const item = await openableActivity(user, id);
  const live = item?.kind === 'live' ? await getLiveClass(id) : null;
  if (!live) return Response.json({ ok: false }, { status: 404 });
  const status = await classStatus(live.start_at, live.duration_min, live.zoom_meeting_id, live.zoom_account);
  // final: it will not start again, so nobody needs to ask any more.
  return Response.json({ ok: true, status, final: status === 'ended' && !mayStart(live) }, { headers: { 'Cache-Control': 'no-store' } });
}

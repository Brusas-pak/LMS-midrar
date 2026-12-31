import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { audit } from '@/lib/db';
import { after } from 'next/server';
import { callToViva, vivaUrl } from '@/lib/lor';
import { isMissingMeeting } from '@/lib/zoom';

/**
 * The Zoom link for an LoR viva, asked for at the moment of joining (never stored or shown early).
 * Students: their own request, from 15 minutes before. Admins: the host start link, fresh each time.
 */
export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: 'Sign in first.' }, { status: 401 });
  const v = await hit('liveJoin', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0 || (user.role !== 'student' && user.role !== 'admin')) {
    return Response.json({ ok: false, error: 'Viva not found.' }, { status: 404 });
  }
  try {
    const url = await vivaUrl(user, id);
    if (!url) return Response.json({ ok: false, error: 'The viva is not open yet. Please come back at your viva time.' }, { status: 403 });
    await audit(user.id, user.role === 'admin' ? 'start_viva' : 'join_viva', 'lor_request', id, {});
    if (user.role === 'admin') after(() => callToViva(id).catch((e) => console.error('callToViva', e)));
    return Response.json({ ok: true, url }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    console.error(e);
    const error = isMissingMeeting(e) ? 'This meeting was deleted in Zoom. Set the viva time again to make a new one.' : 'Zoom did not answer. Try again in a minute.';
    return Response.json({ ok: false, error }, { status: 502 });
  }
}

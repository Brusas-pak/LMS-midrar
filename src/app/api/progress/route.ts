import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { query } from '@/lib/db';
import { claimPlay, playsHere, readParts, saveWatched } from '@/lib/watching';

/**
 * The video player reports every ~15 seconds and when a video starts: { id, play, claim, position, duration, parts }.
 * `parts` are the pieces really played since the last report, [from, to] in seconds. Only pieces not seen before
 * count, and never more than twice the real time that passed (2x is the fastest speed), so skipping, repeating
 * or fake calls cannot fill a video up. `play` is this open player: the last one to start holds the student's
 * one place to play, and any other is told to stop (`stop`) and counts nothing.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });
  {
    const v = await hit('videoProgress', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }
  let body: { id?: unknown; play?: unknown; claim?: unknown; position?: unknown; watched?: unknown; duration?: unknown; parts?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  if (!body || typeof body !== 'object') return Response.json({ ok: false }, { status: 400 });
  const id = Number(body.id);
  const duration = Math.min(86400, Math.max(0, Math.floor(Number(body.duration) || 0)));
  const position = Math.min(86400, Math.max(0, Math.floor(Number(body.position) || 0)));

  const item = await openableActivity(user, id);
  if (!item || (item.kind !== 'video' && item.kind !== 'audio')) return Response.json({ ok: false }, { status: 404 });
  // The item keeps the longest length any player reported (staff previews too), so one faked short length
  // cannot make a video count as watched.
  if (duration > 0) await query('UPDATE activities SET duration_sec = $2 WHERE id = $1 AND (duration_sec IS NULL OR duration_sec < $2)', [id, duration]);
  if (user.role !== 'student') return Response.json({ ok: true }); // staff views are not counted

  const play = typeof body.play === 'string' && /^[0-9a-f-]{36}$/.test(body.play) ? body.play : null;
  if (play) {
    if (body.claim === true) await claimPlay(user.id, play, id);
    else if (!(await playsHere(user.id, play))) return Response.json({ ok: true, stop: true });
  }
  // A page left open from before this version sends only "watched": the seconds up to where it is now.
  const parts = readParts(body.parts ?? [[position - Math.min(35, Math.floor(Number(body.watched) || 0)), position]], duration);
  // A start alone changes nothing, so opening a video does not lose the place reached on another device.
  if (parts.length) await saveWatched(user.id, id, parts, position, duration);
  return Response.json({ ok: true });
}

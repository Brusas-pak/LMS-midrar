import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { queryOne } from '@/lib/db';

/**
 * The video player reports every ~15 seconds: { id, position, watched, duration }.
 * "watched" is the seconds of video really played since the last report. The server never adds more
 * than twice the real time that passed (2x speed is the fastest allowed), and never more than 35 seconds per
 * report (the player reports every 15 seconds), so skipping, idling or fake calls cannot inflate it.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });
  {
    const v = await hit('videoProgress', user.id);
    if (!v.ok) return tooMany(v.retryAfter);
  }
  if (user.role !== 'student') return Response.json({ ok: true }); // staff views are not counted

  let body: { id?: unknown; position?: unknown; watched?: unknown; duration?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const id = Number(body.id);
  const position = Math.max(0, Math.floor(Number(body.position) || 0));
  const watched = Math.max(0, Math.floor(Number(body.watched) || 0));
  const duration = Math.max(0, Math.floor(Number(body.duration) || 0));

  const item = await openableActivity(user, id);
  if (!item || (item.kind !== 'video' && item.kind !== 'audio')) return Response.json({ ok: false }, { status: 404 });

  await queryOne(
    `INSERT INTO watch_progress (user_id, activity_id, seconds_watched, last_position, duration_sec, completed)
     VALUES ($1, $2, LEAST($3, 35), $4, $5, false)
     ON CONFLICT (user_id, activity_id) DO UPDATE SET
       seconds_watched = LEAST(
         watch_progress.seconds_watched
           + LEAST($3, 35, CEIL(EXTRACT(EPOCH FROM now() - watch_progress.updated_at))::int * 2 + 5),
         GREATEST(EXCLUDED.duration_sec, watch_progress.duration_sec, 1) * 3),
       last_position = EXCLUDED.last_position,
       duration_sec  = GREATEST(EXCLUDED.duration_sec, watch_progress.duration_sec),
       updated_at    = now()
     RETURNING 1`,
    [user.id, id, watched, position, duration]
  );
  // Completed = watched at least 90% of the length.
  await queryOne(
    `UPDATE watch_progress SET completed = true
      WHERE user_id = $1 AND activity_id = $2 AND duration_sec > 0 AND seconds_watched >= duration_sec * 0.9
      RETURNING 1`,
    [user.id, id]
  );
  return Response.json({ ok: true });
}

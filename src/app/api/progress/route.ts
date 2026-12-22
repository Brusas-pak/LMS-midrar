import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { query, queryOne } from '@/lib/db';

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
  let body: { id?: unknown; position?: unknown; watched?: unknown; duration?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const id = Number(body.id);
  const position = Math.max(0, Math.floor(Number(body.position) || 0));
  const watched = Math.max(0, Math.floor(Number(body.watched) || 0));
  const duration = Math.min(86400, Math.max(0, Math.floor(Number(body.duration) || 0)));

  const item = await openableActivity(user, id);
  if (!item || (item.kind !== 'video' && item.kind !== 'audio')) return Response.json({ ok: false }, { status: 404 });
  // The item keeps the longest length any player reported (staff previews too), so one faked short length
  // cannot make a video count as watched.
  if (duration > 0) await query('UPDATE activities SET duration_sec = $2 WHERE id = $1 AND (duration_sec IS NULL OR duration_sec < $2)', [id, duration]);
  if (user.role !== 'student') return Response.json({ ok: true }); // staff views are not counted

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
  // Completed = really played at least 90% of the length (the longest length known for this item).
  await queryOne(
    `UPDATE watch_progress w SET completed = true
       FROM activities a
      WHERE w.user_id = $1 AND w.activity_id = $2 AND a.id = w.activity_id
        AND GREATEST(w.duration_sec, COALESCE(a.duration_sec, 0)) > 0
        AND w.seconds_watched >= GREATEST(w.duration_sec, COALESCE(a.duration_sec, 0)) * 0.9
      RETURNING 1`,
    [user.id, id]
  );
  return Response.json({ ok: true });
}

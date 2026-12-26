import 'server-only';
import { query, queryOne } from '@/lib/db';

type Part = [number, number];

/** This player is now the student's one place to play; whichever played before is told so at its next report. */
export async function claimPlay(userId: number, play: string, activityId: number) {
  await query(
    `INSERT INTO now_playing (user_id, play, activity_id) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET play = EXCLUDED.play, activity_id = EXCLUDED.activity_id, at = now()`,
    [userId, play, activityId]
  );
}

export const playsHere = async (userId: number, play: string) =>
  Boolean(await queryOne('SELECT 1 FROM now_playing WHERE user_id = $1 AND play = $2', [userId, play]));

/** Pieces as sent by the browser: whole seconds inside the video, at most 50; anything odd is left out. */
export function readParts(raw: unknown, duration: number): Part[] {
  if (!Array.isArray(raw) || duration <= 0) return [];
  const out: Part[] = [];
  for (const p of raw.slice(0, 50)) {
    if (!Array.isArray(p)) continue;
    const from = Math.max(0, Math.round(Number(p[0]))), to = Math.min(duration, Math.round(Number(p[1])));
    if (Number.isFinite(from) && Number.isFinite(to) && to > from) out.push([from, to]);
  }
  return out;
}

/** The first `seconds` of these pieces. */
function within(parts: Part[], seconds: number): Part[] {
  const out: Part[] = [];
  for (const [from, to] of parts) {
    const take = Math.min(to - from, seconds);
    if (take <= 0) break;
    out.push([from, from + take]);
    seconds -= take;
  }
  return out;
}

/** Adds the pieces to what the student has seen of this video. seconds_watched is the length of all different pieces. */
export async function saveWatched(userId: number, activityId: number, parts: Part[], position: number, duration: number) {
  for (let tries = 0; tries < 3; tries++) {
    const row = await queryOne<{ version: string; gap: number }>(
      `SELECT updated_at::text AS version, GREATEST(0, CEIL(EXTRACT(EPOCH FROM now() - updated_at)))::int AS gap
         FROM watch_progress WHERE user_id = $1 AND activity_id = $2`,
      [userId, activityId]
    );
    // Twice the time since the last report. Up to 2 minutes, so a report that failed can be sent again with the next one.
    const add = within(parts, row ? Math.min(120, Number(row.gap) * 2 + 2) : 35);
    const ranges = `{${add.map(([a, b]) => `[${a},${b})`).join(',')}}`;
    const saved = row
      ? // Rows from before pieces were kept (seen is null): what was counted is taken as the stretch up to where they stopped.
        // Nothing is saved when another report got in between; then it is worked out again.
        await query(
          `UPDATE watch_progress w SET seen = n.m, last_position = $4, duration_sec = GREATEST($5, w.duration_sec), updated_at = clock_timestamp(),
                  seconds_watched = (SELECT COALESCE(sum(upper(r) - lower(r)), 0)::int FROM unnest(n.m) AS r)
             FROM (SELECT COALESCE(o.seen, CASE WHEN o.had > 0 THEN int4multirange(int4range(GREATEST(0, o.last_position - o.had), GREATEST(0, o.last_position - o.had) + o.had)) ELSE '{}'::int4multirange END) + $3::int4multirange AS m
                     FROM (SELECT seen, last_position, LEAST(seconds_watched, GREATEST(duration_sec, $5)) AS had FROM watch_progress WHERE user_id = $1 AND activity_id = $2) o) n
            WHERE w.user_id = $1 AND w.activity_id = $2 AND w.updated_at::text = $6 RETURNING 1`,
          [userId, activityId, ranges, position, duration, row.version]
        )
      : await query(
          `INSERT INTO watch_progress (user_id, activity_id, seen, seconds_watched, last_position, duration_sec, completed)
           SELECT $1, $2, $3::int4multirange, (SELECT COALESCE(sum(upper(r) - lower(r)), 0)::int FROM unnest($3::int4multirange) AS r), $4, $5, false
           ON CONFLICT (user_id, activity_id) DO NOTHING RETURNING 1`,
          [userId, activityId, ranges, position, duration]
        );
    if (saved.length) break;
  }
  // Completed = at least 90% of the video really seen (the longest length known for this item). It is never taken back.
  await query(
    `UPDATE watch_progress w SET completed = true
       FROM activities a
      WHERE w.user_id = $1 AND w.activity_id = $2 AND a.id = w.activity_id AND NOT w.completed
        AND GREATEST(w.duration_sec, COALESCE(a.duration_sec, 0)) > 0
        AND w.seconds_watched >= GREATEST(w.duration_sec, COALESCE(a.duration_sec, 0)) * 0.9`,
    [userId, activityId]
  );
}

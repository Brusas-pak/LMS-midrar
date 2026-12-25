import 'server-only';
import { query, queryOne } from '@/lib/db';

/** Device ids are made by the browser (random, kept in its storage). */
export const cleanDevice = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null);

const MAX_SWITCHES = 3;

export type Claim = { ok: true; moved?: boolean } | { ok: false; busy?: boolean; error: string };

/**
 * A student may be in a class on one device only. The first device holds it; another device is refused
 * unless the student asks to move (takeover), at most 3 times per class.
 */
export async function claimDevice(userId: number, activityId: number, device: string, via: 'page' | 'app', takeover: boolean): Promise<Claim> {
  const row = await queryOne<{ device: string; switches: number; held: boolean; via: string }>(
    `SELECT device, switches, via,
            (CASE WHEN via = 'page' THEN updated_at > now() - interval '75 seconds' ELSE updated_at > now() - interval '4 hours' END) AS held
       FROM live_devices WHERE user_id = $1 AND activity_id = $2`,
    [userId, activityId]
  );
  const other = row && row.device !== device;
  if (other && row.held) {
    if (!takeover) return { ok: false, busy: true, error: 'This class is already open on another device.' };
    // A Zoom app cannot be closed from here, so a class open in the app moves to another device once only.
    if (row.via === 'app' && row.switches >= 1) return { ok: false, error: 'This class is open in the Zoom app on another device. Join there, or ask the office for help.' };
    if (row.switches >= MAX_SWITCHES) return { ok: false, error: 'You have moved this class between devices too often. Ask the office for help.' };
  }
  await query(
    `INSERT INTO live_devices (user_id, activity_id, device, via) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, activity_id) DO UPDATE
        SET switches   = live_devices.switches + CASE WHEN live_devices.device <> EXCLUDED.device AND $5 THEN 1 ELSE 0 END,
            device     = EXCLUDED.device,
            via        = EXCLUDED.via,
            updated_at = now()`,
    [userId, activityId, device, via, Boolean(other && row.held)]
  );
  return { ok: true, moved: Boolean(other && row.held) };
}

/** A ping from the page: false when another device has taken the class over. */
export async function keepDevice(userId: number, activityId: number, device: string | null) {
  const row = await queryOne(
    `UPDATE live_devices SET updated_at = now() WHERE user_id = $1 AND activity_id = $2 AND device = $3 AND via = 'page' RETURNING 1`,
    [userId, activityId, device ?? '']
  );
  return Boolean(row);
}

/** The page closed: free the class for another device at once. */
export async function releaseDevice(userId: number, activityId: number, device: string | null) {
  await query(
    `UPDATE live_devices SET updated_at = now() - interval '5 hours' WHERE user_id = $1 AND activity_id = $2 AND device = $3 AND via = 'page'`,
    [userId, activityId, device ?? '']
  );
}

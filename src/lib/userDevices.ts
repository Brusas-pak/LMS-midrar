import 'server-only';
import { query } from '@/lib/db';
import { deviceLine, placeLine, type DeviceInfo } from '@/lib/deviceInfo';

export type DeviceRow = { id: number; device: string; kind: string; where: string; signedIn: string; active: string; live: string | null; mine: boolean };
export type DeviceView = { rows: DeviceRow[]; loose: string[] };

const ago = (d: Date | string | null) => {
  if (!d) return '—';
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60_000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' }).format(new Date(d));
};

/** Where an account is signed in now, and which device is in a live class right now, as ready text. */
export async function loadDevices(userId: number, myDevice: string): Promise<DeviceView> {
  const [sessions, live] = await Promise.all([
    query<{ id: string; device_id: string; info: Partial<DeviceInfo>; created_at: Date; last_seen: Date | null; last_ip: string }>(
      `SELECT id, device_id, info, created_at, last_seen, last_ip FROM sessions
        WHERE user_id = $1 AND expires_at > now() ORDER BY COALESCE(last_seen, created_at) DESC LIMIT 20`,
      [userId]
    ),
    query<{ device_id: string; device: string; title: string }>(
      `SELECT la.device_id, la.device, a.title FROM live_attendance la JOIN activities a ON a.id = la.activity_id
        WHERE la.user_id = $1 AND la.left_at IS NULL AND la.last_seen > now() - interval '3 minutes'
          AND la.joined_at > now() - interval '4 hours' ORDER BY la.joined_at DESC`,
      [userId]
    ),
  ]);
  const liveOn = new Map(live.filter((l) => l.device_id).map((l) => [l.device_id, l.title]));
  return {
    rows: sessions.map((s) => ({
      id: Number(s.id),
      device: deviceLine(s.info),
      kind: String(s.info?.kind ?? 'Unknown'),
      where: [placeLine(s.info), s.last_ip && `IP ${s.last_ip}`].filter(Boolean).join(' · ') || 'Place not known (local)',
      signedIn: ago(s.created_at),
      active: ago(s.last_seen),
      live: liveOn.get(s.device_id) ?? null,
      mine: !!myDevice && s.device_id === myDevice,
    })),
    loose: live.filter((l) => !l.device_id || !sessions.some((s) => s.device_id === l.device_id)).map((l) => `${l.title} · ${l.device || 'device not known'}`),
  };
}

export async function deviceCount(userId: number): Promise<number> {
  const r = await query<{ n: string }>('SELECT count(*)::text AS n FROM sessions WHERE user_id = $1 AND expires_at > now()', [userId]);
  return Number(r[0]?.n ?? 0);
}

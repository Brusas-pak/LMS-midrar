import { Laptop, Radio, Smartphone, Tablet } from 'lucide-react';
import { query } from '@/lib/db';
import { deviceLine, placeLine, type DeviceInfo } from '@/lib/deviceInfo';
import { deviceId } from '@/lib/securityLog';
import { SignOutButton } from './DeviceButtons';

const ago = (d: Date | string | null) => {
  if (!d) return '—';
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60_000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' }).format(new Date(d));
};
const ICON = { Mobile: Smartphone, Tablet, Computer: Laptop, Unknown: Laptop } as const;

/** Where this account is signed in now, and which device is in a live class right now. */
export async function Devices({ userId, canSignOut }: { userId: number; canSignOut: boolean }) {
  const [sessions, live, mine] = await Promise.all([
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
    deviceId(),
  ]);
  const liveOn = new Map(live.filter((l) => l.device_id).map((l) => [l.device_id, l.title]));
  const loose = live.filter((l) => !l.device_id || !sessions.some((s) => s.device_id === l.device_id));

  return (
    <div className="card mt-5 p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="font-bold tracking-tight">Signed-in devices</p>
        <span className="rounded-full bg-paper px-2 text-xs text-muted">{sessions.length}</span>
        {canSignOut && sessions.length > 1 && <SignOutButton userId={userId} sessionId={null} label="Sign out all" />}
      </div>
      {loose.map((l, i) => (
        <p key={i} className="mb-2 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          <Radio size={15} className="animate-pulse" /> In a live class now: {l.title} · {l.device || 'device not known'}
        </p>
      ))}
      {sessions.length === 0 ? (
        <p className="text-sm text-muted">Not signed in on any device.</p>
      ) : (
        <ul className="divide-y divide-line">
          {sessions.map((s) => {
            const Icon = ICON[(s.info?.kind as keyof typeof ICON) ?? 'Unknown'] ?? Laptop;
            const place = placeLine(s.info);
            const onLive = liveOn.get(s.device_id);
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-paper text-muted"><Icon size={17} /></span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">
                    {deviceLine(s.info)}
                    {mine && s.device_id === mine && <span className="ml-2 rounded-full bg-brand-soft px-2 text-xs text-brand-dark">this browser</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {[place, s.last_ip && `IP ${s.last_ip}`].filter(Boolean).join(' · ') || 'Place not known (local)'} · signed in {ago(s.created_at)} · active {ago(s.last_seen)}
                  </p>
                  {onLive && (
                    <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 text-xs font-semibold text-red-700">
                      <Radio size={12} className="animate-pulse" /> Live class now: {onLive}
                    </p>
                  )}
                </div>
                {canSignOut && <SignOutButton userId={userId} sessionId={Number(s.id)} label="Sign out" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

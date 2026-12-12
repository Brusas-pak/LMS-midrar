import 'server-only';
import { queryOne } from '@/lib/db';

export type LiveClass = { zoom_meeting_id: string; zoom_passcode: string; start_at: Date | string; duration_min: number };

/** Students may join from 15 minutes before the start until 30 minutes after the planned end. */
export function liveState(startAt: Date | string, durationMin: number, now = Date.now()) {
  const start = new Date(startAt).getTime();
  const end = start + durationMin * 60_000;
  if (now < start - 15 * 60_000) return 'upcoming' as const;
  if (now > end + 30 * 60_000) return 'ended' as const;
  return 'open' as const;
}

export function getLiveClass(activityId: number) {
  return queryOne<LiveClass>(
    'SELECT zoom_meeting_id, zoom_passcode, start_at, duration_min FROM live_classes WHERE activity_id = $1',
    [activityId]
  );
}

/** "Sat 13 Dec, 7:30 pm" in Pakistan time. */
export function formatClassTime(d: Date | string) {
  return new Date(d).toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/** "19:30" -> "7:30 PM": the office reads 12-hour time, whatever the phone's own setting. */
export function time12(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Every 5 minutes of the day. */
export const TIMES = Array.from({ length: 288 }, (_, i) => `${String(Math.floor(i / 12)).padStart(2, '0')}:${String((i % 12) * 5).padStart(2, '0')}`);

export const field = 'h-11 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-sm dark:bg-paper';

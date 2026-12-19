/**
 * Students see a live class only on its own day (Pakistan time), or while it is still running past midnight.
 * Older and later classes stay hidden, so old Zoom links are not around. `l` is the live_classes row.
 */
export const LIVE_TODAY = `(
  (l.start_at AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date
  OR now() BETWEEN l.start_at AND l.start_at + make_interval(mins => l.duration_min + 30)
)`;

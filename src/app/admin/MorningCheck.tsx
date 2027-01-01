import { getCurrentUser } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { pkTime, todaysClasses } from '@/lib/scheduleToday';
import { pkToday, todayLog } from '@/lib/scheduleLog';
import { dayPlan } from '@/lib/timetable';
import { MorningPopup } from './MorningPopup';

/**
 * Admins: until today's schedule has been sent (on the LMS or on WhatsApp), every visit to the
 * admin pages shows a reminder with today's classes and a way to paste the schedule. When a timetable is uploaded, the
 * classes it has for today are offered first; they are only made on the schedule page, after a look.
 */
export async function MorningCheck() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') return null;
  if ((await todayLog()).length) return null;
  // A class for today already made today (e.g. before this log existed) also counts as sent.
  const made = await queryOne(
    `SELECT 1 FROM live_classes l JOIN activities a ON a.id = l.activity_id
      WHERE NOT a.archived
        AND (a.created_at AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date
        AND (l.start_at AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date
      LIMIT 1`
  );
  if (made) return null;
  const [today, plan] = await Promise.all([todaysClasses(), dayPlan(pkToday()).catch(() => null)]);
  const rows = [...(plan?.rows ?? [])].sort((a, b) => a.when.localeCompare(b.when));
  return (
    <MorningPopup
      day={pkToday()}
      plan={plan && { ready: rows.filter((r) => r.on).map((r) => ({ key: r.key, time: pkTime(`${r.when}:00+05:00`), subject: r.topic || 'Class', batch: r.batchLabel })), check: rows.filter((r) => !r.on).length }}
      classes={today.map((c) => ({ id: Number(c.id), time: pkTime(c.start_at), subject: c.subject, course: `${c.course} · ${c.batch}` }))}
    />
  );
}

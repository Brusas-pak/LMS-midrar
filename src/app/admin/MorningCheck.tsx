import { getCurrentUser } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { pkTime, todaysClasses } from '@/lib/scheduleToday';
import { pkToday, todayLog } from '@/lib/scheduleLog';
import { MorningPopup } from './MorningPopup';

/**
 * Admins: until today's schedule has been sent (on the LMS or on WhatsApp), every visit to the
 * admin pages shows a reminder with today's classes and a way to paste the schedule.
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
  const today = await todaysClasses();
  return (
    <MorningPopup
      day={pkToday()}
      classes={today.map((c) => ({ id: Number(c.id), time: pkTime(c.start_at), subject: c.subject, course: `${c.course} · ${c.batch}` }))}
    />
  );
}

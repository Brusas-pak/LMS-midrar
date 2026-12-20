import { getCurrentUser } from '@/lib/auth';
import { pkTime, todaysClasses } from '@/lib/scheduleToday';
import { MorningPopup } from './MorningPopup';

/** Admins: once a day, the first admin page opened shows today's classes and a way to paste the schedule. */
export async function MorningCheck() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') return null;
  const today = await todaysClasses();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  return (
    <MorningPopup
      day={day}
      classes={today.map((c) => ({ id: Number(c.id), time: pkTime(c.start_at), subject: c.subject, course: `${c.course} · ${c.batch}` }))}
    />
  );
}

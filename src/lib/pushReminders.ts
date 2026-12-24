import 'server-only';
import { query } from '@/lib/db';
import { OPEN_ROW } from '@/lib/access';
import { formatClassTime } from '@/lib/live';
import { notifyOnce, pushConfigured } from '@/lib/push';

const g = globalThis as unknown as { __pushRemindAt?: number };

/** Who may open this batch now and would get the reminder (students only). */
const STUDENTS_OF = `SELECT e.user_id FROM enrollments e JOIN batches b ON b.id = e.batch_id
  JOIN users u ON u.id = e.user_id AND u.role = 'student' AND u.active
 WHERE e.batch_id = $1 AND ${OPEN_ROW}`;

/**
 * Timed phone reminders, each sent once per student (push_sent):
 * - a live class starts within 15 minutes;
 * - an exam has just opened (in the last 30 minutes, and still open).
 * Called every minute by the background tick (demo: the cron tick; company server: its own loop).
 */
export async function sendDueReminders() {
  if (!pushConfigured()) return;
  const now = Date.now();
  if (g.__pushRemindAt && now - g.__pushRemindAt < 50_000) return;
  g.__pushRemindAt = now;
  try {
    const classes = await query<{ activity_id: string; title: string; batch_id: string; start_at: Date }>(
      `SELECT l.activity_id, a.title, s.batch_id, l.start_at FROM live_classes l
         JOIN activities a ON a.id = l.activity_id AND a.visible AND NOT a.archived
         JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
        WHERE l.start_at BETWEEN now() - interval '5 minutes' AND now() + interval '15 minutes'
        LIMIT 50`
    );
    for (const c of classes) {
      const ids = (await query<{ user_id: string }>(STUDENTS_OF, [c.batch_id])).map((r) => Number(r.user_id));
      await notifyOnce(ids, `class-${c.activity_id}`, {
        title: 'Class starting soon',
        body: `${c.title} · ${formatClassTime(c.start_at)}. Tap to join.`,
        url: `/learn/${c.batch_id}/live/${c.activity_id}`,
      });
    }
    const exams = await query<{ activity_id: string; title: string; batch_id: string; closes_at: Date }>(
      `SELECT t.activity_id, a.title, s.batch_id, t.closes_at FROM exams t
         JOIN activities a ON a.id = t.activity_id AND a.visible AND NOT a.archived
         JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
        WHERE t.opens_at BETWEEN now() - interval '30 minutes' AND now() AND t.closes_at > now()
        LIMIT 50`
    );
    for (const x of exams) {
      const ids = (await query<{ user_id: string }>(STUDENTS_OF, [x.batch_id])).map((r) => Number(r.user_id));
      await notifyOnce(ids, `exam-${x.activity_id}`, {
        title: 'Exam is open',
        body: `${x.title} · closes ${formatClassTime(x.closes_at)}.`,
        url: `/learn/${x.batch_id}/exam/${x.activity_id}`,
      });
    }
  } catch (e) {
    console.error('sendDueReminders', e);
  }
}

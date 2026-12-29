import { query } from '@/lib/db';

type Today = { id: string; title: string; start_at: Date | string; duration_min: number; subject: string; subject_id: string; batch_id: string; batch: string; course: string; movable: boolean; opens_at: Date | string; zoom_meeting_id: string; zoom_account_id: string | null };

export const pkTime = (d: Date | string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(d));

/** Today's classes across every batch (Pakistan date), so the office sees the whole day at once. */
export async function todaysClasses() {
  return query<Today>(
    `SELECT a.id, a.title, l.start_at, l.duration_min, s.title AS subject, s.id AS subject_id, b.id AS batch_id, b.title AS batch, c.title AS course,
            l.zoom_meeting_id, l.zoom_account_id,
            (l.start_at - make_interval(mins => COALESCE(l.lead_min, 15))) AS opens_at,
            (l.start_at - make_interval(mins => COALESCE(l.lead_min, 15)) > now()) AS movable
       FROM live_classes l
       JOIN activities a ON a.id = l.activity_id AND NOT a.archived
       JOIN sections x ON x.id = a.section_id AND NOT x.archived
       JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
       JOIN batches b ON b.id = s.batch_id AND NOT b.archived
       JOIN courses c ON c.id = b.course_id
      WHERE NOT l.zoom_deleted
        AND (l.start_at AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date
      ORDER BY l.start_at, c.title`
  );
}


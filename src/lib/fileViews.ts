import 'server-only';
import { query } from '@/lib/db';

/** Writes down that a student opened a note, picture or link. Never stops the file from opening. */
export async function noteFileView(userId: number, activityId: number) {
  try {
    await query(
      `INSERT INTO file_views (user_id, activity_id) VALUES ($1, $2)
       ON CONFLICT (user_id, activity_id) DO UPDATE SET last_at = now(), times = file_views.times + 1
        WHERE file_views.last_at < now() - interval '1 minute'`,
      [userId, activityId]
    );
  } catch (e) {
    console.error('file view not saved', e);
  }
}

import 'server-only';
import { audit, query } from '@/lib/db';

const g = globalThis as unknown as { __batchCloseAt?: number };

/**
 * A published batch whose end date has passed goes private by itself, so it leaves the course list.
 * Students keep it only if their own access date is later than the batch's end (more time given to them);
 * see OPEN_ENROLLMENT in access.ts. Runs at most once every 10 minutes per server, on admin and student pages.
 * Nothing is deleted; every switch is in the audit log (user "System").
 */
export async function closeEndedBatches() {
  const now = Date.now();
  if (g.__batchCloseAt && now - g.__batchCloseAt < 10 * 60_000) return;
  g.__batchCloseAt = now;
  try {
    const rows = await query<{ id: string; title: string }>(
      `UPDATE batches SET status = 'private'
        WHERE status = 'published' AND NOT archived AND end_date IS NOT NULL AND end_date < CURRENT_DATE
        RETURNING id, title`
    );
    for (const r of rows) await audit(null, 'auto_private', 'batch', Number(r.id), { title: r.title, reason: 'end date passed' });
  } catch (e) {
    console.error('closeEndedBatches', e);
  }
}

import { query } from '@/lib/db';
import { NoticePopup } from './NoticePopup';

type Row = { id: string; body: string; course: string };

/**
 * The office's notices for these batches (a cancelled class, a changed time, an apology), until the end of their day.
 * The caller passes only batches the student may open, so a student never sees another batch's notice.
 */
export async function Notices({ batchIds }: { batchIds: number[] }) {
  if (!batchIds.length) return null;
  const rows = await query<Row>(
    `SELECT n.id, n.body, c.title AS course
       FROM notices n JOIN batches b ON b.id = n.batch_id JOIN courses c ON c.id = b.course_id
      WHERE n.batch_id = ANY($1::bigint[]) AND NOT n.archived AND n.until > now()
      ORDER BY n.created_at DESC LIMIT 10`,
    [batchIds]
  );
  if (!rows.length) return null;
  const list = rows.map((r) => ({ id: Number(r.id), body: r.body, course: r.course }));
  return (
    <>
      <section className="mb-5 space-y-2" aria-label="Notices from the office">
        {list.map((n) => (
          <div key={n.id} className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100">
            <p className="text-xs font-bold uppercase tracking-wide">Notice · {n.course}</p>
            <p className="mt-1 whitespace-pre-line">{n.body}</p>
          </div>
        ))}
      </section>
      <NoticePopup notices={list} />
    </>
  );
}

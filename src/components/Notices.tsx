import { query } from '@/lib/db';
import { NoticePopup } from './NoticePopup';
import { NoticeCard, type NoticeItem } from './NoticeCard';
import type { OpenItem } from '@/lib/announcements';
import type { NoticeKind } from '@/lib/noticeText';

type Row = { id: string; body: string; course: string; kind: NoticeKind; subject: string; at: Date | string | null };

const time = (at: Date | string | null) =>
  at ? new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' }).format(new Date(at)) : '';

/**
 * Short class reminders for these batches (new class, time changed, cancelled, recorded only, a note), shown on their own day only.
 * The caller passes only batches the student may open, so a student never sees another batch's reminder.
 */
export async function todayNotices(batchIds: number[]): Promise<NoticeItem[]> {
  if (!batchIds.length) return [];
  const rows = await query<Row>(
    `SELECT n.id, n.body, n.kind, n.subject, n.at, c.title AS course
       FROM notices n JOIN batches b ON b.id = n.batch_id JOIN courses c ON c.id = b.course_id
      WHERE n.batch_id = ANY($1::bigint[]) AND NOT n.archived AND n.until > now()
        -- Only today's (Pakistan time): a reminder for a later day waits for that day.
        AND (COALESCE(n.at, n.created_at) AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date
      ORDER BY n.created_at DESC LIMIT 10`,
    [batchIds]
  );
  return rows.map((r) => ({ id: Number(r.id), body: r.body, course: r.course, kind: r.kind, subject: r.subject, time: time(r.at) }));
}

export async function Notices({ batchIds }: { batchIds: number[] }) {
  return <NoticeList list={await todayNotices(batchIds)} />;
}

/** The cards and the pop-up. In the phone app the cards are left out where the page lists them in its own way, so each can be asked for alone. */
export function NoticeList({ list, open = [], only }: { list: NoticeItem[]; /** For every student: only in the pop-up here, the page shows them itself. */ open?: OpenItem[]; only?: 'cards' | 'popup' }) {
  if (!list.length && !open.length) return null;
  return (
    <>
      {only !== 'popup' && list.length > 0 && (
        <section className="mt-4 mb-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-3" aria-label="Class reminders">
          {list.map((n) => (
            <NoticeCard key={n.id} n={n} />
          ))}
        </section>
      )}
      {only !== 'cards' && <NoticePopup notices={list} open={open} />}
    </>
  );
}

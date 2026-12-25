import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { todaysClasses } from '@/lib/scheduleToday';
import { todayLog } from '@/lib/scheduleLog';
import { MessageCircle, MonitorSmartphone } from 'lucide-react';
import { ScheduleDesk, ChangeTimeButton, HideNoticeButton } from './ScheduleDesk';
import { WaitingPlan } from './WaitingPlan';
import { waitingPlan } from '@/lib/whatsappAgent';

export const metadata = { title: 'Daily schedule' };

type Notice = { id: string; body: string; batch: string; course: string; until: Date | string };

const pkTime = (d: Date | string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(d));

async function Body() {
  await requireUser('admin');
  const [today, log, notices, waiting] = await Promise.all([
    todaysClasses(),
    todayLog(),
    query<Notice>(
      `SELECT n.id, n.body, b.title AS batch, c.title AS course, n.until
         FROM notices n JOIN batches b ON b.id = n.batch_id JOIN courses c ON c.id = b.course_id
        WHERE NOT n.archived AND n.until > now()
        ORDER BY n.created_at DESC LIMIT 50`
    ),
    waitingPlan(),
  ]);
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      {waiting && <WaitingPlan at={waiting.at} rows={waiting.rows} accounts={waiting.accounts} choose={waiting.choose} />}
      <ScheduleDesk />
      <div className="space-y-5">
        <section className={`card p-5 ${log.length ? '' : 'border-amber-300 dark:border-amber-700'}`}>
          <h2 className="font-bold tracking-tight">Today&apos;s schedule</h2>
          {log.length === 0 ? (
            <p className="mt-2 text-sm text-amber-800 dark:text-amber-800">Not sent yet, here or on WhatsApp.</p>
          ) : (
            <ul className="mt-3 space-y-3 text-sm">
              {log.map((r, i) => (
                <li key={i} className="rounded-xl border border-line p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                    {r.via === 'whatsapp' ? <MessageCircle size={13} className="text-emerald-600" /> : <MonitorSmartphone size={13} className="text-brand" />}
                    {r.via === 'whatsapp' ? 'From WhatsApp' : 'From the LMS'} · {r.by} · {pkTime(r.at)}
                  </p>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {r.lines.map((l, j) => (
                      <li key={j} className="rounded-lg bg-slate-900/5 px-2.5 py-1 text-xs dark:bg-white/10">{l}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card p-5">
          <h2 className="font-bold tracking-tight">Today&apos;s classes</h2>
          {today.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No class today yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line text-sm">
              {today.map((c) => (
                <li key={c.id} className="py-2">
                  <Link href={`/admin/batches/${c.batch_id}`} className="font-medium hover:text-brand-dark">
                    {pkTime(c.start_at)} · {c.subject}
                  </Link>
                  <p className="text-xs text-muted">
                    {c.course} · {c.batch} · {c.title} · {c.duration_min} min
                  </p>
                  {c.movable && <ChangeTimeButton id={Number(c.id)} name={c.subject} />}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card p-5">
          <h2 className="font-bold tracking-tight">Reminders students see now</h2>
          {notices.length === 0 ? (
            <p className="mt-2 text-sm text-muted">None.</p>
          ) : (
            <ul className="mt-3 space-y-3 text-sm">
              {notices.map((n) => (
                <li key={n.id} className="rounded-xl border border-line p-3">
                  <p className="text-xs font-semibold text-muted">
                    {n.course} · {n.batch} · until {pkTime(n.until)}
                  </p>
                  <p className="mt-1 line-clamp-4 whitespace-pre-line">{n.body}</p>
                  <HideNoticeButton id={Number(n.id)} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default function SchedulePage() {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-xl font-bold tracking-tight">Daily schedule</h1>
      <p className="mb-5 mt-1 text-sm text-muted">
        Paste the office&apos;s WhatsApp schedule as it is, or write what to change. Nothing changes until you check the list and press Confirm.
      </p>
      <Suspense fallback={<Skeleton />}>
        <Body />
      </Suspense>
    </div>
  );
}

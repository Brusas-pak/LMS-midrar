import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { Bell, CalendarPlus, CircleX, Clock, PlayCircle, Users, type LucideIcon } from 'lucide-react';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { classStatus } from '@/lib/live';
import { KIND_LABEL, type NoticeKind } from '@/lib/noticeText';
import { pkTime as clock, todaysClasses } from '@/lib/scheduleToday';
import { todayLog } from '@/lib/scheduleLog';
import { LiveWatch } from '@/components/LiveWatch';
import { Board, Until } from './Board';
import { openItems } from '@/lib/announcements';
import { ScheduleDesk, ChangeTimeButton, HideNoticeButton, OpenButtons } from './ScheduleDesk';
import { CancelClassButton } from './CancelClass';
import { WaitingPlan } from './WaitingPlan';
import { TimetableDay } from './TimetableDay';
import { dayPlan, pickers } from '@/lib/timetable';
import { waitingPlan } from '@/lib/whatsappAgent';

export const metadata = { title: 'Daily schedule' };

type Notice = { id: string; batch_id: string; body: string; kind: NoticeKind; batch: string; course: string; until: Date | string; later: string | null };
type Today = Awaited<ReturnType<typeof todaysClasses>>[number];

const pkTime = (d: Date | string) => clock(d).toUpperCase();
const ms = (d: Date | string) => new Date(d).getTime();
const nowMs = () => Date.now();
const endOf = (c: Today) => ms(c.start_at) + c.duration_min * 60_000;

/** Its place in the course; the class itself while it is not over. */
const lessonOf = (c: Today) => `/admin/batches/${c.batch_id}?subject=${c.subject_id}`;
const placeOf = (c: Today, now: number) => (endOf(c) > now ? `/admin/batches/${c.batch_id}/live/${c.id}` : lessonOf(c));

const LOOK: Record<NoticeKind, { icon: LucideIcon; cls: string }> = {
  new: { icon: CalendarPlus, cls: 'bg-emerald-50 text-emerald-700' },
  moved: { icon: Clock, cls: 'bg-blue-50 text-blue-700' },
  postponed: { icon: Clock, cls: 'bg-amber-50 text-amber-800' },
  cancelled: { icon: CircleX, cls: 'bg-red-50 text-red-700' },
  not_live: { icon: PlayCircle, cls: 'bg-violet-50 text-violet-700' },
  note: { icon: Bell, cls: 'bg-brand-soft text-amber-800' },
};
const kindOf = (label: string) => (Object.keys(KIND_LABEL) as NoticeKind[]).find((k) => KIND_LABEL[k] === label) ?? 'note';

function Mark({ kind }: { kind: NoticeKind }) {
  const { icon: Icon, cls } = LOOK[kind] ?? LOOK.note;
  return <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${cls}`}><Icon size={18} /></span>;
}

const Empty = ({ children }: { children: string }) => <p className="px-5 py-10 text-center text-sm text-muted">{children}</p>;

/** Asks Zoom only for a class whose time has come, so it loads by itself and never holds up the page. */
async function State({ c }: { c: Today }) {
  const s = await classStatus(c.start_at, c.duration_min, c.zoom_meeting_id, c.zoom_account_id === null ? null : Number(c.zoom_account_id), true);
  if (s === 'live') return <><LiveWatch id={c.id} status={s} /><span className="shrink-0 rounded-full bg-red-600 px-2.5 py-1 text-[12px] font-semibold text-white dark:text-[#1d1b19]">Live now</span></>;
  if (s === 'waiting') return <><LiveWatch id={c.id} status={s} /><span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-800">Not started</span></>;
  if (s === 'ended') return <><LiveWatch id={c.id} status={s} /><span className="shrink-0 rounded-full bg-paper px-2.5 py-1 text-[12px] font-semibold text-muted">Ended</span></>;
  return null;
}

/** The day by the clock: every class of one time stands beside that time. */
function Classes({ list, now }: { list: Today[]; now: number }) {
  if (!list.length) return <Empty>No class today yet. Paste the schedule above.</Empty>;
  const slots = new Map<number, Today[]>();
  for (const c of list) slots.set(ms(c.start_at), [...(slots.get(ms(c.start_at)) ?? []), c]);
  const next = list.find((c) => endOf(c) > now);
  return (
    <ol className="divide-y divide-line">
      {[...slots].map(([at, cs]) => {
        const on = !!next && ms(next.start_at) === at;
        const end = Math.max(...cs.map(endOf));
        return (
          <li key={at} className={`grid grid-cols-[5.75rem_minmax(0,1fr)] py-3 pr-2 sm:pr-4 ${end <= now ? 'opacity-60' : ''}`}>
            <p className="pr-3.5 pt-1 text-right">
              <b className={`block whitespace-nowrap text-[15px] tabular-nums ${on ? 'text-[#a8500c] dark:text-brand' : ''}`}>{pkTime(cs[0].start_at)}</b>
              <span className="text-xs text-muted"><Until at={at} end={end} now={now} /></span>
            </p>
            <ul className="space-y-2">
              {cs.map((c) => (
                <li key={c.id} className={`flex min-h-12 flex-wrap items-center gap-1.5 border-l-[3px] sm:flex-nowrap pl-3 sm:gap-2 ${on ? 'border-brand' : 'border-line'}`}>
                  <Link href={placeOf(c, now)} className="group/class min-w-0 basis-full rounded-lg py-1 sm:flex-1 sm:basis-0">
                    <p className="text-sm font-semibold group-hover/class:text-brand-dark group-hover/class:underline"><bdi>{c.subject}</bdi></p>
                    <p className="text-xs text-muted">{c.course} · {c.batch}</p>
                    {c.movable && <p className="mt-0.5 text-xs font-semibold text-emerald-700">Zoom link opens at {pkTime(c.opens_at)}</p>}
                  </Link>
                  <Suspense fallback={null}><State c={c} /></Suspense>
                  {c.movable && <ChangeTimeButton id={Number(c.id)} name={c.subject} />}
                  {endOf(c) > now && <CancelClassButton id={Number(c.id)} subject={c.subject} batch={`${c.course} · ${c.batch}`} startAt={ms(c.start_at)} movable={c.movable} />}
                  <Link href={lessonOf(c)} aria-label={`Open the batch of ${c.subject}`} className="tap inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-line px-3 text-xs font-semibold sm:h-9 sm:px-3.5 hover:border-brand">
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

async function Body() {
  await requireUser('admin');
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const nextDate = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const [today, log, notices, waiting, open, planToday, planNext] = await Promise.all([
    todaysClasses(),
    todayLog(),
    query<Notice>(
      `SELECT n.id, n.body, n.kind, n.batch_id, b.title AS batch, c.title AS course, n.until,
              CASE WHEN (n.at AT TIME ZONE 'Asia/Karachi')::date > (now() AT TIME ZONE 'Asia/Karachi')::date THEN to_char(n.at AT TIME ZONE 'Asia/Karachi', 'FMDD Mon') END AS later
         FROM notices n JOIN batches b ON b.id = n.batch_id JOIN courses c ON c.id = b.course_id
        WHERE NOT n.archived AND n.until > now()
        ORDER BY (COALESCE(n.at, n.created_at) AT TIME ZONE 'Asia/Karachi')::date, COALESCE(n.at, n.created_at), n.created_at DESC LIMIT 50`
    ),
    waitingPlan(),
    openItems(),
    dayPlan(date),
    dayPlan(nextDate),
  ]);
  // The day the assistant asked about shows as it stands on WhatsApp, with the changes made there.
  const plans = [planToday, planNext].filter((p) => p !== null).map((p) => (waiting?.day === p.date ? { ...p, rows: waiting.rows } : p));
  const pick = plans.length ? await pickers(plans.flatMap((p) => p.rows)) : null;
  const now = nowMs();
  const next = today.find((c) => ms(c.start_at) > now);
  // A reminder or a done line leads to the class it is about; to its batch when that class is not on today's list.
  const about = (text: string, batch: string) => today.find((c) => c.batch === batch && text.includes(c.subject)) ?? null;
  const day = new Date(now).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'long' });
  const done = [...log].reverse().flatMap((r) => r.lines.map((line) => {
    const [label, subject, ...rest] = line.split(' · ');
    return { r, label, subject, rest: rest.join(' · ') };
  }));

  const noticePlace = (n: Notice) => {
    const c = about(n.body, n.batch);
    return c ? placeOf(c, now) : `/admin/batches/${n.batch_id}`;
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{day} · {today.length === 0 ? 'no class yet' : `${today.length} ${today.length === 1 ? 'class' : 'classes'} today`}</p>
        {next && (
          <Link href={placeOf(next, now)} className="tap flex min-w-0 max-w-full items-center gap-2.5 rounded-full bg-[#1d1b19] py-2 pl-2.5 pr-4 text-sm font-semibold text-white dark:bg-[#232a35]">
            <span className="shrink-0 rounded-full bg-brand px-2.5 py-0.5 text-xs text-[#1d1b19]">Next</span>
            <span className="truncate">{pkTime(next.start_at)} · <bdi>{next.subject}</bdi></span>
          </Link>
        )}
      </div>
      {waiting && !(plans.length && waiting.day) && <WaitingPlan at={waiting.at} rows={waiting.rows} accounts={waiting.accounts} choose={waiting.choose} />}
      <TimetableDay key={plans.map((p) => p.date).join()} plans={plans} pick={pick} asked={waiting?.day ?? null} />
      <div id="paste" className="scroll-mt-24"><ScheduleDesk /></div>
      <Board
        panels={[
          { tab: 'Classes', title: "Today's classes", count: today.length, rows: today.length, body: <Classes list={today} now={now} /> },
          {
            tab: 'Reminders', title: 'Students see now', count: open.length + notices.filter((n) => !n.later).length, rows: open.length + notices.length,
            body: open.length + notices.length === 0 ? <Empty>Students see no reminder now.</Empty> : (
              <ul className="divide-y divide-line">
                {open.map((x) => (
                  <li key={`o${x.id}`} className="flex gap-3 px-4 py-3.5 sm:px-5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700"><Users size={18} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-4 break-words text-sm font-medium" dir="auto">{x.link ? x.title : x.body}</p>
                      <p className="mt-0.5 text-xs text-muted">Every student{x.start_at ? ` · Zoom · ${new Date(x.start_at).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short' })}, ${pkTime(x.start_at)}` : ''}</p>
                      <div className="flex justify-end"><OpenButtons id={x.id} meeting={!!x.link} name={x.title} /></div>
                    </div>
                  </li>
                ))}
                {notices.map((n) => (
                  <li key={n.id} className="flex gap-3 px-4 py-3.5 sm:px-5">
                    <Mark kind={n.kind} />
                    <div className="min-w-0 flex-1">
                      <Link href={noticePlace(n)} className="group/class block">
                        <p className="line-clamp-4 whitespace-pre-line break-words text-sm font-medium group-hover/class:text-brand-dark" dir="auto">{n.body}</p>
                        <p className="mt-0.5 text-xs text-muted">{n.course} · {n.batch}</p>
                      </Link>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-muted">{n.later ? `Shows on ${n.later}, the day of the class` : `Shown until ${pkTime(n.until)}`}</p>
                        <HideNoticeButton id={Number(n.id)} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ),
          },
          {
            tab: 'Done', title: 'Done today', count: done.length, rows: done.length,
            body: done.length === 0 ? <Empty>Today&apos;s schedule is not sent yet, here or on WhatsApp.</Empty> : (
              <ul className="divide-y divide-line">
                {done.map(({ r, label, subject, rest }, i) => {
                  const c = subject ? today.find((x) => x.subject === subject && rest.includes(x.batch)) : undefined;
                  return (
                  <li key={i} className="flex gap-3 px-4 py-3.5 sm:px-5">
                    <Mark kind={kindOf(label)} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-col items-start gap-1 text-sm font-semibold">
                        {c ? <Link href={placeOf(c, now)} className="max-w-full break-words hover:text-brand-dark hover:underline"><bdi>{subject}</bdi></Link> : <bdi className="max-w-full break-words">{subject || label}</bdi>}
                        <span className={`rounded-full px-2.5 py-0.5 text-xs ${LOOK[kindOf(label)].cls}`}>{label}</span>
                      </p>
                      {rest && <p className="mt-0.5 text-xs text-muted">{rest}</p>}
                      <p className="mt-0.5 text-xs text-muted">
                        {r.via === 'whatsapp' ? 'WhatsApp' : 'LMS'} · {r.by} · {pkTime(r.at)}
                      </p>
                    </div>
                  </li>
                  );
                })}
              </ul>
            ),
          },
        ]}
      />
    </div>
  );
}

export default function SchedulePage() {
  return (
    <div className="mx-auto max-w-[1280px]">
      <h1 className="site-only mb-1 text-xl font-bold tracking-tight">Daily schedule</h1>
      <Suspense fallback={<Skeleton shape="schedule" />}>
        <Body />
      </Suspense>
    </div>
  );
}

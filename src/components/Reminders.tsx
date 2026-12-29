'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ClassHere } from './ClassHere';
import { LiveWatch } from './LiveWatch';
import { Award, BellRing, CalendarClock, ChevronRight, ClipboardCheck, FileSignature, Layers, LifeBuoy, PlayCircle, ReceiptText, Sparkles, Video } from 'lucide-react';
import type { Cat, Ev, StudentReminders } from '@/lib/reminders';
import { StartsIn } from './StartsIn';
import { useWaiting, wasSeen } from './waiting';

const CATS: { key: Cat; label: string; icon: typeof Video; tone: string }[] = [
  { key: 'class', label: 'Live classes', icon: Video, tone: 'bg-red-50 text-red-600' },
  { key: 'change', label: 'Class updates', icon: CalendarClock, tone: 'bg-blue-50 text-blue-700' },
  { key: 'exam', label: 'Exams', icon: ClipboardCheck, tone: 'bg-violet-50 text-violet-700' },
  { key: 'new', label: 'New lessons', icon: Sparkles, tone: 'bg-brand-soft text-brand-dark' },
  { key: 'study', label: 'Study', icon: Layers, tone: 'bg-sky-100 text-sky-800' },
  { key: 'result', label: 'Results and certificates', icon: Award, tone: 'bg-emerald-50 text-emerald-700' },
  { key: 'letter', label: 'Recommendation letters', icon: FileSignature, tone: 'bg-brand-soft text-brand-dark' },
  { key: 'access', label: 'Course access', icon: CalendarClock, tone: 'bg-amber-50 text-amber-800' },
  { key: 'fees', label: 'Payments', icon: ReceiptText, tone: 'bg-amber-50 text-amber-800' },
  { key: 'help', label: 'Help center', icon: LifeBuoy, tone: 'bg-blue-50 text-blue-700' },
];
const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', hour12: true });

function ClassLine({ c }: { c: Ev }) {
  const now = c.status === 'live' || c.status === 'waiting';
  const href = c.status === 'ended' ? `/learn/${c.batch_id}?tab=recordings` : now ? `/learn/${c.batch_id}/live/${c.id}` : `/learn/${c.batch_id}?tab=live`;
  return (
    <li>
      <ClassHere id={c.id} title={c.title} className="!border-0 !shadow-none">
      <LiveWatch id={c.id} status={c.status} />
      <Link href={href} className={`tap flex items-center gap-3 rounded-xl px-3 py-2.5 ${c.status === 'live' ? 'bg-red-50 ring-1 ring-red-200' : 'hover:bg-paper'}`}>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-muted">
            {c.status === 'live' && <span className="live-dot" />}
            {c.status === 'live' ? 'Live now' : c.status === 'waiting' ? `Starting soon · ${time(c.start_at)}` : c.status === 'ended' ? `Ended · ${time(c.start_at)}` : time(c.start_at)}
          </span>
          <span className="block truncate text-left text-sm font-semibold" dir="auto">{c.title}</span>
          <span className="block truncate text-xs text-muted">{c.batch}</span>
          {c.status === 'upcoming' && <StartsIn at={c.start_at} />}
        </span>
        <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${now ? 'bg-red-600 text-white' : 'bg-paper text-muted'}`}>{now ? 'Join' : c.status === 'ended' ? 'Recordings' : 'Later'}</span>
      </Link>
      </ClassHere>
    </li>
  );
}

/**
 * A student's reminders, sorted into what they are about. `wide` is the full Reminders page (with filter
 * buttons); without it, the panel beside the courses or inside a course.
 */
export function Reminders({ r, wide = false, here = false }: { r: StudentReminders; wide?: boolean; here?: boolean }) {
  const [only, setOnly] = useState<Cat | 'you' | ''>('');
  const classes = [...r.live, ...r.upcoming, ...r.past];
  const count = (k: Cat) => (k === 'class' ? r.live.length + r.upcoming.length : r.notes.filter((n) => n.cat === k).length);
  const groups = CATS.filter((c) => (c.key === 'class' ? classes.length > 0 : count(c.key) > 0));
  const shown = groups.filter((g) => !only || g.key === only || (only === 'you' && g.key !== 'class'));
  useWaiting(); // draws again when the Reminders page has marked them as read
  const total = [...r.live, ...r.notes].filter((x) => x.unread && !wasSeen(x.mark)).length;
  return (
    <section className="card overflow-hidden" aria-label="Reminders">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3.5">
        <BellRing size={17} className="text-brand" />
        <h2 className="text-sm font-bold tracking-tight">{here ? 'Reminders for this course' : 'Reminders'}</h2>
        {total > 0 && <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-xs font-bold tabular-nums text-night">{total}<span className="sr-only"> new</span></span>}
      </div>
      {wide && groups.length > 1 && (
        <div className="flex gap-2 overflow-x-auto border-b border-line px-4 py-3 [scrollbar-width:none]" role="group" aria-label="Show">
          <button type="button" className="chip shrink-0" aria-pressed={!only} onClick={() => setOnly('')}>All</button>
          {r.notes.length > 0 && (
            <button type="button" className="chip shrink-0" aria-pressed={only === 'you'} onClick={() => setOnly(only === 'you' ? '' : 'you')}>
              For you <b className="tabular-nums">{r.notes.length}</b>
            </button>
          )}
          {groups.map((g) => (
            <button key={g.key} type="button" className="chip shrink-0" aria-pressed={only === g.key} onClick={() => setOnly(only === g.key ? '' : g.key)}>
              {g.label} {count(g.key) > 0 && <b className="tabular-nums">{count(g.key)}</b>}
            </button>
          ))}
        </div>
      )}
      {groups.length === 0 && (
        <div className="px-5 py-9 text-center">
          <PlayCircle className="mx-auto text-brand" size={26} />
          <p className="mt-2 text-sm font-semibold">All caught up</p>
          <p className="text-xs text-muted">Classes, exams and new lessons show here.</p>
        </div>
      )}
      <div key={only} className="settle-in divide-y divide-line">
        {shown.map((g) => (
          <div key={g.key} className="px-2 py-3">
            <h3 className="mb-1.5 flex items-center gap-2 px-2 text-[13px] font-bold tracking-tight">
              <span className={`grid h-7 w-7 place-items-center rounded-lg ${g.tone}`}><g.icon size={15} /></span>
              {g.label}
            </h3>
            <ul className="space-y-1">
              {g.key === 'class'
                ? classes.map((c) => <ClassLine key={c.id} c={c} />)
                : r.notes.filter((n) => n.cat === g.key).map((n) => (
                    <li key={n.key}>
                      <Link href={n.href} className="tap flex items-center gap-2 rounded-xl px-3 py-2.5 hover:bg-paper">
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold leading-snug">{n.title}{n.unread && <i className="new-dot" role="img" aria-label="New" />}</span>
                          <span className="block text-left text-xs text-muted" dir="auto">{n.text}</span>
                          <span className="mt-0.5 block text-xs font-semibold text-brand-dark">{n.cta}</span>
                        </span>
                        <ChevronRight size={16} className="shrink-0 text-muted" />
                      </Link>
                    </li>
                  ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

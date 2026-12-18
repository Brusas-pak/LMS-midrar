'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Radio } from 'lucide-react';

/** Shows the real number; if it starts out of view, it counts up from 0 when scrolled to. */
export function CountUp({ to, suffix = '' }: { to: number; suffix?: string }) {
  const [n, setN] = useState(to);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    let hidden = false;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) {
        if (!hidden) setN(0);
        hidden = true;
        return;
      }
      io.disconnect();
      if (!hidden) return; // already on screen: keep the number as it is
      const start = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, (t - start) / 1400);
        setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(node);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to]);
  return <span ref={el}>{n.toLocaleString('en-US')}{suffix}</span>;
}

export type ScheduleItem = { id: number; course: string; batch: string; start: string | null; startLabel: string; upcoming: boolean; facts: string; price: string };

/** "Admissions open": the next batch with a countdown, and the schedule with All / Upcoming / Ongoing. */
export function Admissions({ items }: { items: ScheduleItem[] }) {
  const [tab, setTab] = useState<'all' | 'upcoming' | 'ongoing'>('all');
  const next = items.find((i) => i.upcoming && i.start);
  const shown = items.filter((i) => tab === 'all' || (tab === 'upcoming') === i.upcoming);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      {next ? (
        <div className="rise relative overflow-hidden rounded-3xl bg-night p-7 text-white">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/40 blur-3xl" />
          <p className="relative flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
            <span className="rounded-full bg-amber-300 px-3 py-1 text-night">★ New course</span>
            <span className="rounded-full bg-white/15 px-3 py-1">Starts {next.startLabel}</span>
          </p>
          <h3 className="relative mt-4 text-3xl font-extrabold tracking-tight">{next.course}</h3>
          <p className="relative text-white/70">{next.batch}</p>
          {next.facts && <p className="relative mt-3 text-sm text-white/85">{next.facts}</p>}
          <p className="relative mt-6 text-xs font-bold uppercase tracking-[0.2em] text-white/60">Classes start in</p>
          <Countdown to={next.start!} />
          <div className="relative mt-6 flex flex-wrap items-center gap-4">
            {next.price && <span className="text-3xl font-extrabold">{next.price}</span>}
            <Link href={`/courses/${next.id}`} className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 font-bold transition hover:-translate-y-0.5 hover:bg-brand-dark">
              Enroll now <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid place-items-center rounded-3xl border border-dashed border-line p-10 text-center text-muted">New batches will be announced here.</div>
      )}

      <div className="card rise p-5" style={{ animationDelay: '80ms' }}>
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold tracking-tight">Course schedule</p>
          <div className="flex rounded-full bg-paper p-1 text-xs font-bold uppercase">
            {(['all', 'upcoming', 'ongoing'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-full px-3 py-1.5 transition ${tab === t ? 'bg-surface text-brand-dark shadow' : 'text-muted'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <ul className="mt-4 divide-y divide-line">
          {shown.map((i) => {
            const d = i.start ? new Date(i.start) : null;
            return (
              <li key={i.id}>
                <Link href={`/courses/${i.id}`} className="group flex items-center gap-4 py-3">
                  <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-xl text-center leading-none ${i.upcoming ? 'bg-brand-soft text-brand-dark' : 'bg-emerald-50 text-emerald-700'}`}>
                    {i.upcoming && d ? (
                      <span><span className="block text-xl font-extrabold">{d.getUTCDate()}</span><span className="text-[10px] font-bold uppercase">{d.toLocaleString('en', { month: 'short', timeZone: 'UTC' })}</span></span>
                    ) : (
                      <span className="text-[10px] font-extrabold uppercase"><Radio size={16} className="mx-auto mb-0.5" />Live</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold group-hover:text-brand-dark">{i.course}</span>
                    <span className="block truncate text-xs text-muted">{i.facts || i.batch}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    {i.price && <span className="block font-bold">{i.price}</span>}
                    <span className={`text-[11px] font-semibold ${i.upcoming ? 'text-brand-dark' : 'text-emerald-700'}`}>{i.upcoming ? <DaysLeft to={i.start} /> : 'In progress'}</span>
                  </span>
                </Link>
              </li>
            );
          })}
          {shown.length === 0 && <li className="py-6 text-center text-sm text-muted"><CalendarDays className="mx-auto mb-1" size={18} />Nothing here right now.</li>}
        </ul>
      </div>
    </div>
  );
}

/** "37 days left" until a batch starts; worked out in the browser so it is right for the visitor's day. */
function DaysLeft({ to }: { to: string | null }) {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => to && setDays(Math.ceil((new Date(to).getTime() - Date.now()) / 86400000));
    tick();
    const t = setInterval(tick, 3600000);
    return () => clearInterval(t);
  }, [to]);
  if (days === null) return <>Starting soon</>;
  if (days < 0) return <>Started</>;
  if (days === 0) return <>Starts today</>;
  return <>{days === 1 ? '1 day left' : `${days} days left`}</>;
}

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? 0 : Math.max(0, new Date(to).getTime() - now);
  const parts = [
    ['Days', Math.floor(left / 86400000)],
    ['Hours', Math.floor(left / 3600000) % 24],
    ['Mins', Math.floor(left / 60000) % 60],
    ['Secs', Math.floor(left / 1000) % 60],
  ] as const;
  if (now !== null && left === 0) return <p className="relative mt-2 rounded-xl bg-white/10 py-3 text-center font-bold">Classes have started</p>;
  return (
    <div className="relative mt-2 grid grid-cols-4 gap-2" aria-label="Time until classes start">
      {parts.map(([k, v]) => (
        <span key={k} className="rounded-xl bg-white/10 py-2 text-center">
          <span className="block text-2xl font-extrabold tabular-nums">{now === null ? '--' : String(v).padStart(2, '0')}</span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-white/60">{k}</span>
        </span>
      ))}
    </div>
  );
}

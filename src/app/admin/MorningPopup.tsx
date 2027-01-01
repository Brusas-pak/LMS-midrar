'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CalendarCheck, CalendarClock, ClipboardPaste, MessageCircle } from 'lucide-react';
import { GlassDialog, Pill } from '@/components/GlassDialog';
import { classOpen } from '@/lib/classDock';

/** What the uploaded timetable has for today: classes ready to be made, and how many need a look first. */
type Plan = { ready: { key: string; time: string; subject: string; batch: string }[]; check: number };
type C = { id: number; time: string; subject: string; course: string };
/**
 * "Later" holds for this visit only, so it is kept in memory: every opening or refresh of the site asks again, until
 * the schedule is sent. Coming back to a tab that was left for ten minutes is a visit too.
 */
let later = '';
const AWAY = 10 * 60_000;

export function MorningPopup({ day, classes, plan }: { day: string; classes: C[]; plan: Plan | null }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (later === day || path.startsWith('/admin/schedule') || path.startsWith('/admin/zoom')) return;
    const t = setTimeout(() => setOpen(true), 500);
    return () => clearTimeout(t);
  }, [day, path]);

  useEffect(() => {
    let left = 0, t: ReturnType<typeof setTimeout> | undefined;
    const seen = () => {
      if (document.visibilityState !== 'visible') {
        left = Date.now();
        return;
      }
      const long = left > 0 && Date.now() - left > AWAY;
      left = 0;
      if (!long || classOpen()) return;
      later = '';
      // Asks the server first: when the schedule was sent meanwhile, this popup is gone before it would open.
      router.refresh();
      clearTimeout(t);
      t = setTimeout(() => {
        if (!/^\/admin\/(schedule|zoom)/.test(location.pathname)) setOpen(true);
      }, 2500);
    };
    document.addEventListener('visibilitychange', seen);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [router]);

  const close = useCallback(() => {
    later = day;
    setOpen(false);
  }, [day]);

  if (!open) return null;
  const ready = plan?.ready ?? [];
  const n = ready.length;
  if (n)
    return (
      <GlassDialog label="Today's schedule" icon={<CalendarClock size={18} />} title="Today's schedule is not sent yet" onClose={close} small>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Your uploaded timetable has {n === 1 ? 'this class' : `these ${n} classes`} for today. Make {n === 1 ? 'it' : 'them'} from there: you look once and confirm.
        </p>
        <ul className="[scrollbar-width:thin] mt-3 max-h-[min(13.5rem,34svh)] divide-y divide-slate-900/10 overflow-y-auto overscroll-contain rounded-2xl bg-white/60 px-3 dark:divide-white/10 dark:bg-white/5">
          {ready.map((c) => (
            <li key={c.key} className="grid grid-cols-[4.25rem_minmax(0,1fr)] py-1.5 text-[13px]">
              <span className="font-semibold tabular-nums text-brand-dark dark:text-brand">{c.time}</span>
              <span className="min-w-0">
                <span className="block font-semibold"><bdi>{c.subject}</bdi></span>
                <span className="block text-xs text-muted">{c.batch}</span>
              </span>
            </li>
          ))}
        </ul>
        {plan!.check > 0 && <p className="mt-2 text-xs text-muted">{plan!.check} more {plan!.check === 1 ? 'needs' : 'need'} a look there first.</p>}
        <Link href="/admin/schedule" className="btn-primary mt-3 min-h-11 w-full justify-center rounded-full" onClick={close}>
          <CalendarCheck size={17} /> Make from the timetable
        </Link>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Link href="/admin/schedule#paste" className="btn min-h-11 justify-center rounded-full border border-white/60 bg-white/50 dark:border-white/10 dark:bg-white/5" onClick={close}>Paste instead</Link>
          <button type="button" className="btn min-h-11 justify-center rounded-full border border-white/60 bg-white/50 dark:border-white/10 dark:bg-white/5" onClick={close}>Later</button>
        </div>
      </GlassDialog>
    );
  return (
    <GlassDialog label="Today's schedule" icon={<CalendarClock size={18} />} title="Today's schedule is not sent yet" onClose={close}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {plan && (plan.check ? `The timetable has ${plan.check} more for today, but ${plan.check === 1 ? 'it needs' : 'they need'} a look first. ` : 'The timetable has no class left to make today. ')}
        Paste it here or send it to the WhatsApp assistant. This reminder comes back on each visit until it is sent.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {classes.length === 0 ? (
          <Pill tone="amber">No class made for today yet</Pill>
        ) : (
          classes.map((c, i) => (
            <span key={c.id} className="pill-pop inline-flex" style={{ animationDelay: `${120 + i * 60}ms` }}>
              <Pill>
                <span className="text-brand-dark dark:text-brand">{c.time}</span> {c.subject}
              </Pill>
            </span>
          ))
        )}
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link href="/admin/schedule#paste" className="btn-primary flex-1 justify-center rounded-full" onClick={close}>
          <ClipboardPaste size={16} /> Paste today&apos;s schedule
        </Link>
        <button type="button" className="btn flex-1 justify-center rounded-full border border-white/60 bg-white/50 dark:border-white/10 dark:bg-white/5" onClick={close}>
          Later
        </button>
      </div>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted">
        <MessageCircle size={13} /> Sent on WhatsApp? It shows here by itself.
      </p>
    </GlassDialog>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarClock, ClipboardPaste, MessageCircle } from 'lucide-react';
import { GlassDialog, Pill } from '@/components/GlassDialog';

type C = { id: number; time: string; subject: string; course: string };
// Per browser tab: "Later" hides it for this visit only; the next visit shows it again until the schedule is sent.
const KEY = 'lms.scheduleLater';

export function MorningPopup({ day, classes }: { day: string; classes: C[] }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();

  useEffect(() => {
    if (path.startsWith('/admin/schedule') || path.startsWith('/admin/zoom')) return;
    let later = '';
    try {
      later = sessionStorage.getItem(KEY) || '';
    } catch {}
    if (later === day) return;
    const t = setTimeout(() => setOpen(true), 500);
    return () => clearTimeout(t);
  }, [day, path]);

  const close = useCallback(() => {
    try {
      sessionStorage.setItem(KEY, day);
    } catch {}
    setOpen(false);
  }, [day]);

  if (!open) return null;
  return (
    <GlassDialog label="Today's schedule" icon={<CalendarClock size={18} />} title="Today's schedule is not sent yet" onClose={close}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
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
        <Link href="/admin/schedule" className="btn-primary flex-1 justify-center rounded-full" onClick={close}>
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

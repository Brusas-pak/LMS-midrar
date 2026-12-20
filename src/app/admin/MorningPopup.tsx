'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarClock, X } from 'lucide-react';

type C = { id: number; time: string; subject: string; course: string };
const KEY = 'lms.morningSeen';

export function MorningPopup({ day, classes }: { day: string; classes: C[] }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();

  useEffect(() => {
    if (path.startsWith('/admin/schedule')) return;
    let seen = '';
    try {
      seen = localStorage.getItem(KEY) || '';
    } catch {}
    if (seen === day) return;
    const t = setTimeout(() => setOpen(true), 400);
    return () => clearTimeout(t);
  }, [day, path]);

  const close = () => {
    try {
      localStorage.setItem(KEY, day);
    } catch {}
    setOpen(false);
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Today's classes">
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <p className="flex items-center gap-2 font-bold tracking-tight">
            <CalendarClock size={18} className="text-brand" /> Today&apos;s classes
          </p>
          <button type="button" onClick={close} aria-label="Close" className="rounded-full p-1 hover:bg-black/5">
            <X size={18} />
          </button>
        </div>
        {classes.length === 0 ? (
          <p className="text-sm text-muted">No class is made for today yet. Paste today&apos;s schedule and the Zoom links are made for you.</p>
        ) : (
          <ul className="mb-2 divide-y divide-line text-sm">
            {classes.map((c) => (
              <li key={c.id} className="py-2">
                <p className="font-medium">{c.time} · {c.subject}</p>
                <p className="text-xs text-muted">{c.course}</p>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex gap-2">
          <Link href="/admin/schedule" className="btn-primary flex-1 justify-center" onClick={close}>
            Paste today&apos;s schedule
          </Link>
          <button type="button" className="btn flex-1 justify-center border border-line" onClick={close}>
            Later
          </button>
        </div>
      </div>
    </div>
  );
}

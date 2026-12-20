'use client';

import { useEffect, useState } from 'react';
import { Megaphone, X } from 'lucide-react';

type N = { id: number; body: string; course: string };
const KEY = 'lms.seenNotices';

/** Shows each new notice once as a popup; after that it stays as a banner on the page. */
export function NoticePopup({ notices }: { notices: N[] }) {
  const [open, setOpen] = useState<N[]>([]);

  useEffect(() => {
    let seen: number[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(KEY) || '[]');
    } catch {}
    const fresh = notices.filter((n) => !seen.includes(n.id));
    if (!fresh.length) return;
    const t = setTimeout(() => setOpen(fresh), 300);
    return () => clearTimeout(t);
  }, [notices]);

  const close = () => {
    try {
      const seen: number[] = JSON.parse(localStorage.getItem(KEY) || '[]');
      localStorage.setItem(KEY, JSON.stringify([...new Set([...seen, ...open.map((n) => n.id)])].slice(-100)));
    } catch {}
    setOpen([]);
  };

  if (!open.length) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Notice from the office">
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <p className="flex items-center gap-2 font-bold tracking-tight">
            <Megaphone size={18} className="text-brand" /> Notice from the office
          </p>
          <button type="button" onClick={close} aria-label="Close" className="rounded-full p-1 hover:bg-black/5">
            <X size={18} />
          </button>
        </div>
        {open.map((n) => (
          <div key={n.id} className="mb-3 rounded-xl border border-line p-3 text-sm">
            <p className="text-xs font-semibold text-muted">{n.course}</p>
            <p className="mt-1 whitespace-pre-line">{n.body}</p>
          </div>
        ))}
        <button type="button" className="btn-primary w-full" onClick={close}>
          OK
        </button>
      </div>
    </div>
  );
}

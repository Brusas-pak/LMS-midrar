'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { GlassDialog } from './GlassDialog';
import { NoticeCard, type NoticeItem } from './NoticeCard';

const KEY = 'lms.seenNotices';

/** Shows each new reminder once as a glass popup; after that it stays as a card on the page. */
export function NoticePopup({ notices }: { notices: NoticeItem[] }) {
  const [open, setOpen] = useState<NoticeItem[]>([]);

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

  const close = useCallback(() => {
    setOpen((now) => {
      try {
        const seen: number[] = JSON.parse(localStorage.getItem(KEY) || '[]');
        localStorage.setItem(KEY, JSON.stringify([...new Set([...seen, ...now.map((n) => n.id)])].slice(-100)));
      } catch {}
      return [];
    });
  }, []);

  if (!open.length) return null;
  return (
    <GlassDialog label="Class reminders" icon={<BellRing size={18} />} title={open.length === 1 ? 'Class reminder' : `${open.length} class reminders`} onClose={close}>
      <div className="space-y-2.5">
        {open.map((n, i) => (
          <div key={n.id} className="pill-pop" style={{ animationDelay: `${100 + i * 70}ms` }}>
            <NoticeCard n={n} glass />
          </div>
        ))}
      </div>
      <button type="button" className="btn-primary mt-5 w-full justify-center rounded-full" onClick={close}>
        Got it
      </button>
    </GlassDialog>
  );
}

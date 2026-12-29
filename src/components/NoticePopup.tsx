'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { GlassDialog } from './GlassDialog';
import type { OpenItem } from '@/lib/announcements';
import { OpenCard } from './OpenCard';
import { NoticeCard, type NoticeItem } from './NoticeCard';

const KEY = 'lms.seenNotices';
/** A class reminder by its number; one for every student by its number and time, so a new time shows again. */
type Mark = number | string;
const openMark = (x: OpenItem) => `o${x.id}-${x.start_at ?? ''}`;

/** Shows each new reminder once as a glass popup; after that it stays as a card on the page. */
export function NoticePopup({ notices, open: all }: { notices: NoticeItem[]; open: OpenItem[] }) {
  const [show, setShow] = useState<{ notices: NoticeItem[]; all: OpenItem[] } | null>(null);
  // The page may be drawn again with the same lists: only what is in them counts.
  const lists = JSON.stringify([notices, all]);

  useEffect(() => {
    const [notices, all] = JSON.parse(lists) as [NoticeItem[], OpenItem[]];
    let seen: Mark[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(KEY) || '[]');
    } catch {}
    const fresh = { notices: notices.filter((n) => !seen.includes(n.id)), all: all.filter((x) => !seen.includes(openMark(x))) };
    if (!fresh.notices.length && !fresh.all.length) return;
    const t = setTimeout(() => setShow(fresh), 300);
    return () => clearTimeout(t);
  }, [lists]);

  const close = useCallback(() => {
    setShow((now) => {
      try {
        const seen: Mark[] = JSON.parse(localStorage.getItem(KEY) || '[]');
        localStorage.setItem(KEY, JSON.stringify([...new Set([...seen, ...(now?.notices ?? []).map((n) => n.id), ...(now?.all ?? []).map(openMark)])].slice(-100)));
      } catch {}
      return null;
    });
  }, []);

  if (!show) return null;
  const count = show.notices.length;
  return (
    <GlassDialog label="Reminders" icon={<BellRing size={18} />} title={show.all.length ? (count ? 'Reminders' : 'For every student') : count === 1 ? 'Class reminder' : `${count} class reminders`} onClose={close}>
      <div className="space-y-2.5">
        {show.all.map((x) => <div key={x.id} className="pill-pop"><OpenCard x={x} /></div>)}
        {show.notices.map((n, i) => (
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

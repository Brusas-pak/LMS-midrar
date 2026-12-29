'use client';

import { Megaphone, Video } from 'lucide-react';
import type { OpenItem } from '@/lib/announcements';
import { StartsIn } from './StartsIn';

const when = (iso: string) => {
  const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(d);
  const at = new Date(iso);
  const time = at.toLocaleString('en-US', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', hour12: true });
  return day(at) === day(new Date()) ? `Today, ${time}` : `${at.toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'long' })}, ${time}`;
};

/**
 * For every student, whatever their course: an orientation on Zoom, or a notice. It has its own blue look, so it is
 * never taken for a class. The link goes straight to Zoom: on a phone the Zoom app opens by itself.
 */
export function OpenCard({ x }: { x: OpenItem }) {
  const Icon = x.link ? Video : Megaphone;
  return (
    <article className="open-card">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15"><Icon size={21} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[#cfe0ff]">{x.link ? 'Live on Zoom, open to every student' : 'For every student'}</p>
          <h3 className="mt-0.5 text-left text-lg font-bold leading-snug tracking-tight" dir="auto">{x.title}</h3>
          {x.start_at && <p className="mt-1 text-sm font-medium" suppressHydrationWarning>{when(x.start_at)}</p>}
          {x.start_at && <StartsIn at={x.start_at} label="Starts in" zero="On now" className="!px-0 !text-[13px] !text-[#cfe0ff]" />}
          {x.body && <p className="mt-1 whitespace-pre-line text-left text-sm leading-relaxed" dir="auto">{x.body}</p>}
        </div>
      </div>
      {x.link && (
        <a href={x.link} target="_blank" rel="noopener noreferrer" className="tap mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-[15px] font-bold text-[#0b3c9b] hover:bg-[#e8f0ff]">
          <Video size={19} /> Join on Zoom
        </a>
      )}
    </article>
  );
}

export function OpenCards({ list, className = 'my-4' }: { list: OpenItem[]; className?: string }) {
  if (!list.length) return null;
  return (
    <section className={`grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-3 ${className}`} aria-label="For every student">
      {list.map((x) => <OpenCard key={x.id} x={x} />)}
    </section>
  );
}

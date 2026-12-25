'use client';

import { useState } from 'react';
import { ExternalLink, FileText, Play, X } from 'lucide-react';
import type { Demo } from '@/lib/demo';

/** Free demo lessons on the public course page: videos and audio play here, papers and links open in a new tab. */
export function DemoLessons({ demos }: { demos: Demo[] }) {
  const [on, setOn] = useState<Demo | null>(null);
  return (
    <section id="demo" className="mt-8 scroll-mt-24">
      <h2 className="text-xl font-bold tracking-tight">Free demo</h2>
      <p className="mb-3 text-sm text-muted">See how the classes are before you enrol. No account needed.</p>
      {on && (
        <div className="settle-in mb-3 overflow-hidden rounded-2xl border border-line bg-black">
          <div className="flex items-center gap-3 px-4 py-2 text-white">
            <p className="min-w-0 flex-1 truncate text-sm font-semibold">{on.title}</p>
            <button type="button" onClick={() => setOn(null)} aria-label="Close the demo" className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/15"><X size={18} /></button>
          </div>
          {on.kind === 'audio' ? (
            <audio key={on.id} src={`/api/demo/${on.id}`} controls autoPlay controlsList="nodownload" className="w-full p-4" />
          ) : (
            <video key={on.id} src={`/api/demo/${on.id}`} controls autoPlay playsInline controlsList="nodownload" className="aspect-video w-full" />
          )}
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {demos.map((d) => {
          const plays = d.kind === 'video' || d.kind === 'audio';
          const Icon = plays ? Play : d.kind === 'link' ? ExternalLink : FileText;
          const inside = (
            <>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand text-white"><Icon size={18} /></span>
              <span className="min-w-0">
                <span className="block truncate font-semibold">{d.title}</span>
                <span className="block truncate text-xs text-muted">{d.subject}</span>
              </span>
            </>
          );
          const cls = `card flex w-full items-center gap-3 p-3 text-left transition hover:border-brand ${on?.id === d.id ? 'border-brand' : ''}`;
          return (
            <li key={d.id}>
              {plays ? (
                <button type="button" onClick={() => setOn(d)} aria-pressed={on?.id === d.id} className={cls}>{inside}</button>
              ) : (
                <a href={d.url ?? `/api/demo/${d.id}`} target="_blank" rel="noopener noreferrer" className={cls}>{inside}</a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

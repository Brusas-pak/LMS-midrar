'use client';

import { useState } from 'react';
import { CalendarDays, Users } from 'lucide-react';
import { BatchCover } from '@/components/BatchCover';

export type PublicBatch = {
  id: number;
  title: string;
  course: string;
  qualId: number;
  qualification: string;
  status: 'published' | 'coming_soon';
  start: string;
  desc: string;
  trainers: string;
  hasCover: boolean;
};

/** Course catalogue with one tab per programme, like the institute's current LMS. */
export function HomeCourses({ batches }: { batches: PublicBatch[] }) {
  const tabs = [...new Map(batches.map((b) => [b.qualId, b.qualification])).entries()];
  const [tab, setTab] = useState<number | 0>(0);
  const shown = tab ? batches.filter((b) => b.qualId === tab) : batches;

  if (!batches.length) {
    return <p className="card p-8 text-center text-sm text-muted">New courses will appear here soon.</p>;
  }

  return (
    <>
      <div role="tablist" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {[[0, 'All courses'] as const, ...tabs].map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition ${
              tab === id ? 'border-brand bg-brand text-white' : 'border-line bg-surface text-muted hover:border-brand hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((b) => (
          <li key={b.id} className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5">
            <div className="relative aspect-[2/1] overflow-hidden">
              {b.hasCover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/cover/${b.id}`} alt={b.course} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
              ) : (
                <BatchCover id={b.id} title={b.course} initials className="h-full w-full" />
              )}
              <span
                className={`absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  b.status === 'coming_soon' ? 'bg-white text-night' : 'bg-brand text-white'
                }`}
              >
                {b.status === 'coming_soon' ? 'Coming soon' : 'Running'}
              </span>
            </div>
            <div className="flex flex-1 flex-col p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-dark">{b.qualification}</p>
              <h3 className="mt-1 font-bold leading-snug tracking-tight">{b.course}</h3>
              <p className="text-sm text-muted">{b.title}</p>
              {b.desc && <p className="mt-2 line-clamp-2 text-sm text-muted">{b.desc}</p>}
              <div className="mt-auto space-y-1 pt-4 text-xs text-muted">
                {b.trainers && (
                  <p className="flex items-center gap-1.5">
                    <Users size={13} className="shrink-0" /> <span className="truncate">{b.trainers}</span>
                  </p>
                )}
                {b.start && (
                  <p className="flex items-center gap-1.5">
                    <CalendarDays size={13} className="shrink-0" /> Starts {b.start}
                  </p>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

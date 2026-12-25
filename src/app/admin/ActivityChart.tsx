'use client';

import { useState } from 'react';
import { Bars } from '@/components/DashCharts';
import type { Day } from '@/lib/overview';

const nice = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Students per day; the two views share one chart, which grows again when you switch. */
export function ActivityChart({ days }: { days: Day[] }) {
  const [kind, setKind] = useState<'live' | 'watched'>('live');
  return (
    <section className="card min-w-0 p-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold tracking-tight">Learning activity</h2>
          <p className="text-xs text-muted">Different students each day, last 25 days</p>
        </div>
        <div className="flex gap-1 rounded-full bg-paper p-1" role="group" aria-label="Show">
          {([['live', 'Live classes'], ['watched', 'Recordings']] as const).map(([k, t]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-full px-3.5 py-1.5 text-[13px] transition ${kind === k ? 'bg-[#1d1b19] font-semibold text-white dark:bg-line' : 'text-muted hover:text-ink'}`}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <Bars key={kind} label={kind === 'live' ? 'Students in live classes per day' : 'Students watching recordings per day'} every={6} data={days.map((d) => ({ label: nice(d.day), value: d[kind], tip: `${nice(d.day)}: ${d[kind] ? `${d[kind]} student${d[kind] === 1 ? '' : 's'}` : 'nobody'}` }))} />
    </section>
  );
}

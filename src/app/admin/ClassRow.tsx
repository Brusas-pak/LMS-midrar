'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ClassHere } from '@/components/ClassHere';
import { LiveWatch } from '@/components/LiveWatch';
import { ChevronRight, Video } from 'lucide-react';
import { Drawer, Facts } from '@/components/Drawer';

export type OverviewClass = { id: number; batchId: number; title: string; course: string; batch: string; when: string; minutes: number; joined: number; enrolled: number; status: 'live' | 'waiting' | 'upcoming' | 'ended' };
const STATE = { live: 'Live now', waiting: 'Starting soon', upcoming: 'Upcoming', ended: 'Ended' } as const;

/** One class on the overview. A tap shows its details with the button that starts it. */
export function ClassRow({ c }: { c: OverviewClass }) {
  const [open, setOpen] = useState(false);
  const live = c.status === 'live';
  return (
    <li>
      <LiveWatch id={c.id} status={c.status} />
      <button type="button" onClick={() => setOpen(true)} className={`tap flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-paper ${live ? 'bg-red-50' : ''}`}>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${live ? 'bg-red-600 text-white' : 'bg-brand-soft text-brand-dark'}`}><Video size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold" dir="auto">{c.title}</span>
          <span className="block truncate text-xs text-muted">{c.course} · {c.when}</span>
        </span>
        <span className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${live ? 'bg-red-600 text-white' : c.status === 'waiting' ? 'bg-amber-50 text-amber-800' : 'bg-paper text-muted'}`}>{STATE[c.status]}</span>
        <ChevronRight size={16} className="hidden shrink-0 text-muted sm:block" />
      </button>
      {open && (
        <Drawer
          title={c.title}
          sub={`${c.course} · ${c.batch}`}
          icon={<Video size={18} />}
          onClose={() => setOpen(false)}
          foot={
            <>
              <Link href={`/admin/batches/${c.batchId}`} className="btn-ghost">Open batch</Link>
              <ClassHere id={c.id} className="!w-auto"><Link href={`/admin/batches/${c.batchId}/live/${c.id}`} className="btn-primary">{live ? 'Join as host' : 'Start as host'}</Link></ClassHere>
            </>
          }
        >
          <Facts items={[['Time', c.when], ['Enrolled', c.enrolled], ['Joined', c.joined]]} />
          <p className="text-sm text-muted">
            {live ? 'The class is on. Whoever started it first stays the host.' : c.status === 'ended' ? 'The class is over. Its recording shows in the batch when it is added.' : 'Whoever starts the class first is its host. Students join from their dashboard as soon as it starts.'}
          </p>
        </Drawer>
      )}
    </li>
  );
}

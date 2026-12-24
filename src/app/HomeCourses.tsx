'use client';

import { formatPrice } from '@/lib/price';
import { initialsOf } from '@/lib/initials';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CalendarDays, Clock, PlayCircle, RotateCcw } from 'lucide-react';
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
  trainers: string[];
  hasCover: boolean;
  price: string;
  duration: string;
  sessions: number | null;
  delivery: 'live' | 'recorded';
};

export function CoverImage({ b, className = '' }: { b: Pick<PublicBatch, 'id' | 'course' | 'hasCover'>; className?: string }) {
  return b.hasCover ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/cover/${b.id}`} alt={b.course} loading="lazy" className={`object-cover ${className}`} />
  ) : (
    <BatchCover id={b.id} title={b.course} initials className={className} />
  );
}


/** Course catalogue with filters (programme, teacher, live or recorded), like almidrar.com. */
export function HomeCourses({ batches }: { batches: PublicBatch[] }) {
  // ?programme=ID (from the Courses menu) picks that programme; it follows the menu as it changes.
  const fromUrl = Number(useSearchParams().get('programme')) || 0;
  const [seen, setSeen] = useState(fromUrl);
  const [quals, setQuals] = useState<number[]>(fromUrl ? [fromUrl] : []);
  if (seen !== fromUrl) {
    setSeen(fromUrl);
    setQuals(fromUrl ? [fromUrl] : []);
  }
  const [teachers, setTeachers] = useState<string[]>([]);
  const [modes, setModes] = useState<string[]>([]);
  // Like almidrar.com: a few courses first, the rest one tap away (on phones they swipe sideways).
  const [all, setAll] = useState(false);
  const FIRST = 6;

  const facets = useMemo(() => {
    const count = <K,>(keys: K[]) => {
      const m = new Map<K, number>();
      keys.forEach((k) => m.set(k, (m.get(k) ?? 0) + 1));
      return [...m.entries()];
    };
    return {
      quals: count(batches.map((b) => b.qualId)).map(([id, n]) => [id, batches.find((b) => b.qualId === id)!.qualification, n] as const),
      teachers: count(batches.flatMap((b) => b.trainers)).sort((a, b) => b[1] - a[1]),
      modes: count(batches.map((b) => b.delivery)),
    };
  }, [batches]);

  const shown = batches.filter(
    (b) =>
      (!quals.length || quals.includes(b.qualId)) &&
      (!teachers.length || b.trainers.some((t) => teachers.includes(t))) &&
      (!modes.length || modes.includes(b.delivery))
  );
  const flip = <T,>(list: T[], set: (v: T[]) => void, v: T) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const filtered = quals.length + teachers.length + modes.length > 0;

  if (!batches.length) return <p className="card p-8 text-center text-sm text-muted">New courses will appear here soon.</p>;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="min-w-0">
        {/* Phones: programme chips instead of the side filter. */}
        <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
          <button type="button" onClick={() => setQuals([])} className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${!quals.length ? 'border-brand bg-brand text-white' : 'border-line'}`}>
            All
          </button>
          {facets.quals.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setQuals(quals.length === 1 && quals[0] === id ? [] : [id])}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${quals.length === 1 && quals[0] === id ? 'border-brand bg-brand text-white' : 'border-line'}`}>
              {label}
            </button>
          ))}
        </div>
        <p className="mb-4 text-sm text-muted">
          {shown.length} {shown.length === 1 ? 'course' : 'courses'}
          <span className="sm:hidden">{shown.length > 1 ? ' · swipe to see more' : ''}</span>
        </p>
        <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-3">
          {shown.map((b, idx) => (
            <li key={b.id} className={`card group flex w-[78%] shrink-0 snap-start flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/5 sm:w-auto ${!all && idx >= FIRST ? 'sm:hidden' : ''}`}>
              <Link href={`/courses/${b.id}`} className="relative block aspect-[16/10] overflow-hidden">
                <CoverImage b={b} className="h-full w-full transition duration-500 group-hover:scale-[1.04]" />
                {b.status === 'coming_soon' && (
                  <span className="absolute left-3 top-3 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-night">Coming soon</span>
                )}
              </Link>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex flex-wrap gap-1.5">
                  {b.duration && <Chip icon={<Clock size={12} />}>{b.duration}</Chip>}
                  {b.sessions && <Chip icon={<PlayCircle size={12} />}>{b.sessions} sessions</Chip>}
                  {!b.duration && !b.sessions && b.start && <Chip icon={<CalendarDays size={12} />}>Starts {b.start}</Chip>}
                </div>
                <h3 className="mt-3 text-lg font-bold leading-snug tracking-tight">
                  <Link href={`/courses/${b.id}`} className="hover:text-brand-dark">{b.course}</Link>
                </h3>
                <p className="text-sm text-muted">{b.title}</p>
                {b.desc && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{b.desc}</p>}
                {b.trainers.length > 0 && (
                  <div className="mt-3 flex items-center gap-2">
                    <span className="flex -space-x-2">
                      {b.trainers.slice(0, 3).map((t) => (
                        <span key={t} className="grid h-7 w-7 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand-dark ring-2 ring-surface">
                          {initialsOf(t)}
                        </span>
                      ))}
                    </span>
                    <span className="truncate text-xs font-medium text-muted">
                      {b.trainers[0]}
                      {b.trainers.length > 1 && ` +${b.trainers.length - 1}`}
                    </span>
                  </div>
                )}
                <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                  <span className="font-bold tracking-tight">{formatPrice(b.price) || <span className="text-sm font-medium text-muted">{b.delivery === 'live' ? 'Live classes' : 'Recorded'}</span>}</span>
                  <Link href={`/courses/${b.id}`} className="btn-primary rounded-full px-4 py-1.5">
                    View course
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
        {!shown.length && <p className="card p-8 text-center text-sm text-muted">No course matches these filters.</p>}
        {shown.length > FIRST && (
          <div className="mt-6 hidden justify-center sm:flex">
            <button type="button" className="btn-ghost rounded-full px-5" onClick={() => setAll(!all)}>
              {all ? 'Show fewer courses' : `Show all ${shown.length} courses`}
            </button>
          </div>
        )}
      </div>

      <aside className="card hidden h-fit space-y-6 p-5 lg:sticky lg:top-24 lg:block">
        <Facet title="Programme">
          {facets.quals.map(([id, label, n]) => (
            <Check key={id} label={label} n={n} on={quals.includes(id)} toggle={() => flip(quals, setQuals, id)} />
          ))}
        </Facet>
        {facets.teachers.length > 0 && (
          <Facet title="Teacher">
            {facets.teachers.map(([t, n]) => (
              <Check key={t} label={t} n={n} on={teachers.includes(t)} toggle={() => flip(teachers, setTeachers, t)} />
            ))}
          </Facet>
        )}
        <Facet title="Classes">
          {facets.modes.map(([m, n]) => (
            <Check key={m} label={m === 'live' ? 'Live' : 'Recorded'} n={n} on={modes.includes(m)} toggle={() => flip(modes, setModes, m)} />
          ))}
        </Facet>
        {filtered && (
          <button type="button" onClick={() => { setQuals([]); setTeachers([]); setModes([]); }} className="btn-ghost w-full">
            <RotateCcw size={14} /> Reset filters
          </button>
        )}
      </aside>
    </div>
  );
}

function Chip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
      {icon} {children}
    </span>
  );
}

function Facet({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-brand-dark">{title}</p>
      <div className="max-h-56 space-y-1 overflow-y-auto">{children}</div>
    </div>
  );
}

function Check({ label, n, on, toggle }: { label: string; n: number; on: boolean; toggle: () => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-sm hover:bg-paper">
      <input type="checkbox" checked={on} onChange={toggle} className="h-4 w-4 accent-[#f48a33]" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="rounded-full bg-paper px-2 text-xs text-muted">{n}</span>
    </label>
  );
}

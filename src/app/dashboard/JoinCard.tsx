import Link from 'next/link';
import { CalendarDays, ChevronRight, Sparkles } from 'lucide-react';
import { BatchCover } from '@/components/BatchCover';
import { formatPrice } from '@/lib/price';

export type JoinBatch = { id: string; title: string; course: string; start_date: Date | string | null; short_desc: string; cover_key: string | null; price: string };

export const day = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

/** A course the student is not in yet: opens its public page, where they can enroll. */
export function JoinCard({ b, soon = false }: { b: JoinBatch; soon?: boolean }) {
  const fee = formatPrice(b.price);
  return (
    <Link href={`/courses/${b.id}`} className="card group flex w-[min(17rem,80vw)] shrink-0 snap-start flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative h-36 overflow-hidden">
        <BatchCover id={b.id} title={b.course} coverKey={b.cover_key} className="h-full w-full transition duration-500 group-hover:scale-105" />
        {soon && (
          <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
            <Sparkles size={12} /> Coming soon
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="font-bold leading-snug tracking-tight">{b.course}</p>
        <p className="mt-0.5 text-xs font-semibold text-muted">{b.title}</p>
        {b.short_desc && <p className="mt-1 line-clamp-2 text-xs text-muted">{b.short_desc}</p>}
        {soon && b.start_date && (
          <p className="mt-3 flex items-center gap-1 text-xs text-muted">
            <CalendarDays size={13} /> Starts {day(b.start_date)}
          </p>
        )}
        <p className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="font-extrabold tracking-tight">{fee}</span>
          <span className="flex items-center gap-0.5 text-xs font-semibold text-brand-dark">View course <ChevronRight size={14} /></span>
        </p>
      </div>
    </Link>
  );
}

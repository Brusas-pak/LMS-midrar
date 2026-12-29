import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { CampaignCard } from '@/lib/campaign';

/** The campaigns running now as wide picture cards: on the home page and on a student's own pages. */
export function CampaignCards({ list, className = '' }: { list: CampaignCard[]; className?: string }) {
  if (!list.length) return null;
  return (
    <ul className={`grid gap-5 ${list.length > 1 ? 'md:grid-cols-2' : ''} ${className}`}>
      {list.map((c) => (
        <li key={c.id}>
          <Link href={`/offers/${c.id}`} className="tap group relative isolate flex min-h-64 flex-col justify-end overflow-hidden rounded-3xl bg-[#171310] p-5 text-white sm:p-7">
            {c.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/offers/${c.id}`} alt="" loading="lazy" className="absolute inset-0 -z-20 h-full w-full object-cover object-[70%_center] transition duration-500 group-hover:scale-105" />
            )}
            <span className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,rgba(23,19,16,.95)_10%,rgba(23,19,16,.72)_55%,rgba(23,19,16,.3))]" />
            {c.kicker && <span className="text-xs font-bold text-brand">{c.kicker}</span>}
            <span className="mt-1 block text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{c.title} {c.accent && <span className="text-brand">{c.accent}</span>}</span>
            {c.summary && <span className="mt-2 line-clamp-2 max-w-xl text-sm leading-relaxed text-white/80">{c.summary}</span>}
            <span className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-[#1d1b19]">See details <ArrowRight size={16} /></span>
              {c.price && <span className="text-sm">From <b className="text-base">{c.price}</b></span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

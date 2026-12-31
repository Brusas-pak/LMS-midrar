'use client';

import { COUNSELING_TYPES, counselingPicture } from '@/lib/counseling';

/** The kinds of counseling, each with its picture. A tap picks that kind in the form and goes to it. */
export function TypeCards() {
  const pick = (t: string) => {
    const kind = document.getElementById('c-kind') as HTMLSelectElement | null;
    if (kind) kind.value = t;
  };
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {COUNSELING_TYPES.map((t) => (
        <li key={t}>
          <a href="#book" onClick={() => pick(t)} aria-label={`Book ${t}`} className="tap group relative block aspect-[8/5] overflow-hidden rounded-2xl bg-night">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={counselingPicture(t)} alt="" width={640} height={400} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]" />
            <span className="absolute inset-0 bg-[linear-gradient(to_top,rgba(20,14,10,0.88),rgba(20,14,10,0.1)_65%)]" aria-hidden />
            <span className="absolute inset-x-3 bottom-2.5 text-[15px] font-bold leading-tight text-white sm:inset-x-4 sm:bottom-3.5 sm:text-lg">{t.replace(' Counseling', '')}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

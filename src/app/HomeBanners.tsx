'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type PublicBanner = { id: number; title: string; link: string };

/**
 * Full-width picture slider at the top of the home page. Moves by itself, pauses on hover, still for reduced motion.
 * Only the banner on screen and its two neighbours are in the page, so thirty banners cost no more than three and
 * the last one leads straight on to the first.
 */
export function HomeBanners({ banners }: { banners: PublicBanner[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = banners.length;
  useEffect(() => {
    if (n < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setTimeout(() => setI((x) => (x + 1) % n), 6000);
    return () => clearTimeout(t);
  }, [n, paused, i]); // `i`: a press of an arrow starts the six seconds again

  return (
    <section
      className="relative overflow-hidden bg-night"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="relative aspect-[1920/796] w-full">
        {banners.map((b, k) => {
          const half = Math.floor(n / 2);
          const off = n < 3 ? k - i : ((k - i + n + half) % n) - half;
          if (Math.abs(off) > 1) return null;
          // eslint-disable-next-line @next/next/no-img-element
          const img = <img src={`/api/banner/${b.id}`} alt={b.title} className="h-full w-full object-cover" decoding="async" fetchPriority={k ? 'auto' : 'high'} />;
          const external = /^https?:/.test(b.link);
          return (
            <div
              key={b.id}
              className="absolute inset-0 transition-transform duration-700 ease-out motion-reduce:transition-none"
              style={{ transform: `translateX(${off * 100}%)` }}
              aria-hidden={k !== i}
            >
              {b.link ? (
                <a href={b.link} className="block h-full" {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} tabIndex={k === i ? 0 : -1}>
                  {img}
                </a>
              ) : (
                img
              )}
            </div>
          );
        })}
      </div>
      {n > 1 && (
        <>
          {[[-1, ChevronLeft, 'left-1.5 sm:left-3', 'Previous'], [1, ChevronRight, 'right-1.5 sm:right-3', 'Next']].map(([d, Icon, pos, label]) => {
            const I = Icon as typeof ChevronLeft;
            return (
              <button
                key={label as string}
                type="button"
                aria-label={label as string}
                onClick={() => setI((x) => (x + (d as number) + n) % n)}
                className={`absolute top-1/2 ${pos} grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-night shadow transition hover:bg-white sm:h-10 sm:w-10 after:absolute after:-inset-2 sm:after:hidden`}
              >
                <I size={20} />
              </button>
            );
          })}
          {n > 8 ? (
            <p className="absolute bottom-2 right-3 hidden rounded-full bg-night/70 px-2.5 py-0.5 text-xs font-medium tabular-nums text-white sm:block">
              {i + 1} / {n}
            </p>
          ) : (
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {banners.map((b, k) => (
              <button
                key={b.id}
                type="button"
                aria-label={`Banner ${k + 1}`}
                onClick={() => setI(k)}
                className={`h-2 rounded-full transition-all ${k === i ? 'w-6 bg-brand' : 'w-2 bg-white/70'}`}
              />
            ))}
          </div>
          )}
        </>
      )}
    </section>
  );
}

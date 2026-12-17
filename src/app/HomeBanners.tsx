'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type PublicBanner = { id: number; title: string; link: string };

/** Full-width picture slider at the top of the home page. Moves by itself, pauses on hover, still for reduced motion. */
export function HomeBanners({ banners }: { banners: PublicBanner[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = banners.length;
  useEffect(() => {
    if (n < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => clearInterval(t);
  }, [n, paused]);

  return (
    <section
      className="relative overflow-hidden bg-night"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="flex transition-transform duration-700 ease-out" style={{ transform: `translateX(-${i * 100}%)` }}>
        {banners.map((b, k) => {
          // eslint-disable-next-line @next/next/no-img-element
          const img = <img src={`/api/banner/${b.id}`} alt={b.title} className="aspect-[1920/700] w-full object-cover" loading={k ? 'lazy' : 'eager'} />;
          const external = /^https?:/.test(b.link);
          return (
            <div key={b.id} className="w-full shrink-0" aria-hidden={k !== i}>
              {b.link ? (
                <a href={b.link} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} tabIndex={k === i ? 0 : -1}>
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
          {[[-1, ChevronLeft, 'left-3', 'Previous'], [1, ChevronRight, 'right-3', 'Next']].map(([d, Icon, pos, label]) => {
            const I = Icon as typeof ChevronLeft;
            return (
              <button
                key={label as string}
                type="button"
                aria-label={label as string}
                onClick={() => setI((x) => (x + (d as number) + n) % n)}
                className={`absolute top-1/2 ${pos} grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-night shadow transition hover:bg-white`}
              >
                <I size={20} />
              </button>
            );
          })}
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
        </>
      )}
    </section>
  );
}

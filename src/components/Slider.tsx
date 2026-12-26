'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Horizontal slider: swipe on phones, arrows on desktop, and it moves by itself every few seconds
 * (pauses while hovered or touched, and stays still for people who ask for less motion).
 */
export function Slider({ children, title, subtitle, auto = 6000 }: { children: ReactNode[]; title: string; subtitle?: string; auto?: number }) {
  const track = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [edge, setEdge] = useState({ start: true, end: false });

  const step = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const card = el.firstElementChild as HTMLElement | null;
    const w = card ? card.offsetWidth + 16 : el.clientWidth * 0.8;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    if (dir === 1 && atEnd) el.scrollTo({ left: 0, behavior: 'smooth' });
    else el.scrollBy({ left: dir * w, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!auto || paused || children.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      // Someone is watching a video in one of the cards: it must not slide away.
      if (document.hidden || [...(track.current?.querySelectorAll('video') ?? [])].some((v) => !v.paused && !v.ended)) return;
      step(1);
    }, auto);
    return () => clearInterval(t);
  }, [auto, paused, children.length]);

  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  };

  return (
    <section
      className="rise mt-8"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      // On phones there is no mouse-leave: start moving again a little after the finger lifts.
      onTouchEnd={() => setTimeout(() => setPaused(false), 8000)}
    >
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold tracking-tight">{title}</h2>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        {children.length > 1 && (
          <div className="hidden gap-1 sm:flex">
            <button type="button" aria-label="Previous" disabled={edge.start} onClick={() => step(-1)} className="rounded-full border border-line bg-surface p-1.5 transition hover:border-brand disabled:opacity-40">
              <ChevronLeft size={16} />
            </button>
            <button type="button" aria-label="Next" onClick={() => step(1)} className="rounded-full border border-line bg-surface p-1.5 transition hover:border-brand">
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      <div
        ref={track}
        onScroll={onScroll}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 items-stretch gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0"
      >
        {children}
      </div>
    </section>
  );
}

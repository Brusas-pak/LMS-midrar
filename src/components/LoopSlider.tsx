'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

/**
 * Cards that keep moving, one at a time, and never jump back to the start: after the last card comes the first again.
 * `copies` are the same cards rendered once more for that loop (hidden from screen readers; links in them need tabIndex -1).
 * It waits while the pointer, a finger or the keyboard is on it, while it is off screen, and for people who ask for less motion.
 */
export function LoopSlider({ items, copies, label, itemClassName, every = 3500 }: { items: ReactNode[]; copies: ReactNode[]; label: string; itemClassName: string; every?: number }) {
  const track = useRef<HTMLUListElement>(null);
  const [loops, setLoops] = useState(false); // only when the cards do not all fit
  const [stopped, setStopped] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const hold = useRef(false);
  const holdUntil = useRef(0);
  const n = items.length;

  /** Width of one step and of the whole set, from the cards themselves. */
  const measure = useCallback(() => {
    const el = track.current;
    if (!el || n < 2 || !el.children[1]) return null;
    const at = (i: number) => (el.children[i] as HTMLElement).offsetLeft;
    const step = at(1) - at(0);
    return { el, step, set: step * n };
  }, [n]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const m = measure();
      setLoops(Boolean(m && m.set > el.clientWidth + 8));
    });
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, [measure]);

  const go = useCallback(
    (dir: 1 | -1) => {
      const m = measure();
      if (!m) return;
      const { el, step, set } = m;
      // The copies look the same, so moving back by one whole set cannot be seen.
      if (dir === 1 && el.scrollLeft >= set - 2) el.scrollLeft -= set;
      if (dir === -1 && el.scrollLeft < step - 2) el.scrollLeft += set;
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ left: (Math.round(el.scrollLeft / step) + dir) * step, behavior: still ? 'auto' : 'smooth' });
    },
    [measure]
  );

  useEffect(() => {
    if (!loops || stopped || !onScreen || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      if (!hold.current && Date.now() > holdUntil.current && !document.hidden) go(1);
    }, every);
    return () => clearInterval(t);
  }, [loops, stopped, onScreen, every, go]);

  // After a swipe into the copies, come back to the real cards once the movement has settled.
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onScroll = () => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const m = measure();
      if (m && m.el.scrollLeft >= m.set - 2) m.el.scrollLeft -= m.set;
    }, 180);
  };
  useEffect(() => () => clearTimeout(settle.current), []);

  /** Arrows: the person is choosing, so the slider waits a while before moving by itself again. */
  const press = (dir: 1 | -1) => {
    holdUntil.current = Date.now() + 8000;
    go(dir);
  };

  const button = 'grid h-11 w-11 place-items-center rounded-full border border-white/40 text-white transition hover:border-white hover:bg-white hover:text-night';
  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => (hold.current = true)}
      onMouseLeave={() => (hold.current = false)}
      onTouchStart={() => (holdUntil.current = Date.now() + 8000)}
      onFocusCapture={() => (hold.current = true)}
      onBlurCapture={() => (hold.current = false)}
    >
      <ul
        ref={track}
        onScroll={onScroll}
        className={`relative -mx-4 flex snap-x snap-mandatory scroll-px-4 items-stretch gap-5 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden ${loops ? '' : 'sm:justify-center-safe'}`}
      >
        {items.map((c, i) => (
          <li key={i} className={`shrink-0 snap-start ${itemClassName}`}>{c}</li>
        ))}
        {loops && copies.map((c, i) => (
          <li key={`copy-${i}`} aria-hidden="true" className={`shrink-0 snap-start ${itemClassName}`}>{c}</li>
        ))}
      </ul>
      {loops && (
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" aria-label="Previous" onClick={() => press(-1)} className={button}><ChevronLeft size={20} /></button>
          <button type="button" aria-label={stopped ? 'Start moving' : 'Stop moving'} onClick={() => setStopped(!stopped)} className={button}>
            {stopped ? <Play size={17} /> : <Pause size={17} />}
          </button>
          <button type="button" aria-label="Next" onClick={() => press(1)} className={button}><ChevronRight size={20} /></button>
        </div>
      )}
    </div>
  );
}

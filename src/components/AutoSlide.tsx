'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A row of cards that goes on by itself, one at a time, and starts again after the last. It waits after a touch, while
 * the keyboard or pointer is on it, while it is off the screen, and stands still for people who ask for less motion.
 */
export function AutoSlide({ children, label, every = 3500 }: { children: ReactNode[]; label: string; every?: number }) {
  const row = useRef<HTMLDivElement>(null);
  const until = useRef(0);
  const seen = useRef(false);
  const hold = useRef(false);

  useEffect(() => {
    const el = row.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => (seen.current = e.isIntersecting), { threshold: 0.5 });
    io.observe(el);
    const t = setInterval(() => {
      if (!seen.current || hold.current || document.hidden || Date.now() < until.current) return;
      const [a, b] = el.children as unknown as HTMLElement[];
      if (!a || !b) return;
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      if (end) el.scrollTo({ left: 0, behavior: 'smooth' });
      else el.scrollBy({ left: b.offsetLeft - a.offsetLeft, behavior: 'smooth' });
    }, every);
    return () => {
      clearInterval(t);
      io.disconnect();
    };
  }, [every]);

  const wait = () => (until.current = Date.now() + 8000);
  return (
    <div
      ref={row}
      role="group"
      aria-label={label}
      className="ap-slide"
      onTouchStart={wait}
      onTouchEnd={wait}
      onMouseEnter={() => (hold.current = true)}
      onMouseLeave={() => (hold.current = false)}
      onFocusCapture={() => (hold.current = true)}
      onBlurCapture={() => (hold.current = false)}
    >
      {children}
    </div>
  );
}

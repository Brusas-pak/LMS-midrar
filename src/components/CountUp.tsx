'use client';

import { useEffect, useRef } from 'react';

/**
 * A number that counts up from 0 each time its page opens. The server sends the real number, so it is right
 * without JavaScript and for screen readers. JavaScript, because CSS cannot count a formatted number; it writes
 * straight to the element, so React does not re-render on every frame.
 */
export function CountUp({ to, prefix = '', suffix = '' }: { to: number; prefix?: string; suffix?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const text = (n: number) => `${prefix}${n.toLocaleString('en-US')}${suffix}`;
  useEffect(() => {
    const node = el.current;
    if (!node || to <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const show = (n: number) => (node.textContent = `${prefix}${n.toLocaleString('en-US')}${suffix}`);
    let from = 0;
    const step = (t: number) => {
      from ||= t;
      const p = Math.min(1, (t - from) / 950);
      show(p === 1 ? to : Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      show(to);
    };
  }, [to, prefix, suffix]);
  return <span ref={el} className="tabular-nums">{text(to)}</span>;
}

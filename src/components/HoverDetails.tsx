'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type Detail = { label: string; value: string };

/**
 * A small details card when the pointer rests on something, like a file's details on the desktop.
 * It waits a moment (so quick mouse moves show nothing), sits in a fixed layer so scrolling lists do not cut it,
 * and also opens on keyboard focus.
 */
export function HoverDetails({ title, details, children, className = '' }: { title: string; details: Detail[]; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number } | null>(null);

  const show = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const up = r.bottom + 190 > window.innerHeight;
      const left = Math.min(Math.max(8, r.left + 12), window.innerWidth - 300);
      setAt(up ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
    }, 450);
  };
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    setAt(null);
  };
  useEffect(() => {
    if (!at) return;
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [at]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <div ref={ref} className={className} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {at &&
        createPortal(
          <div
            role="tooltip"
            className="peek pointer-events-none fixed z-[60] w-72 rounded-2xl border border-line bg-surface/95 p-3 text-xs shadow-xl backdrop-blur-md"
            style={at}
          >
            <p className="mb-1.5 font-semibold leading-snug text-ink">{title}</p>
            <dl className="space-y-0.5">
              {details.map((d) => (
                <div key={d.label} className="flex justify-between gap-3">
                  <dt className="shrink-0 whitespace-nowrap text-muted">{d.label}</dt>
                  <dd className="text-right font-medium text-ink">{d.value}</dd>
                </div>
              ))}
            </dl>
          </div>,
          document.body
        )}
    </div>
  );
}

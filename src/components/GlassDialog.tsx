'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * A soft, frosted "bubble" popup: the page behind is blurred, the card is see-through glass and
 * pops in like a bubble. Escape or the × closes it; focus moves into it and back out when it closes.
 */
export function GlassDialog({ label, icon, title, onClose, children, small }: { label: string; icon?: ReactNode; title: ReactNode; onClose: () => void; children: ReactNode; small?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      before?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="glass-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={box}
        tabIndex={-1}
        className={`bubble-in relative max-h-[85svh] w-full overflow-y-auto overflow-x-hidden rounded-[28px] border border-white/60 bg-white/85 ${small ? 'max-w-sm p-4' : 'max-w-md p-6'} shadow-[0_30px_80px_-20px_rgba(15,23,42,0.45)] outline-none backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/85`}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[28px]" aria-hidden>
          <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-brand/25 blur-3xl" />
          <div className="absolute -bottom-14 -left-10 h-36 w-36 rounded-full bg-sky-400/20 blur-3xl" />
        </div>
        <div className={`relative flex items-center justify-between gap-3 ${small ? 'mb-2' : 'mb-4'}`}>
          <p className={`flex items-center gap-2.5 font-bold tracking-tight ${small ? 'text-base' : 'text-lg'}`}>
            {icon && <span className="grid h-9 w-9 place-items-center rounded-full bg-brand/15 text-brand-dark dark:text-brand">{icon}</span>}
            {title}
          </p>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full bg-white/60 transition hover:bg-white dark:bg-white/10 dark:hover:bg-white/20">
            <X size={16} />
          </button>
        </div>
        <div className="relative">{children}</div>
      </div>
    </div>
  );
}

/** A small rounded chip, as used inside the glass popups. */
export function Pill({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'brand' | 'green' | 'amber' | 'red' | 'sky' }) {
  const cls = {
    plain: 'bg-white/70 text-slate-700 dark:bg-white/10 dark:text-slate-200',
    brand: 'bg-brand text-white',
    green: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
    amber: 'bg-amber-400/20 text-amber-900 dark:text-amber-800', // dark theme maps amber-800 to a light yellow (amber-200 turns dark there)
    red: 'bg-red-500/15 text-red-700 dark:text-red-700',
    sky: 'bg-sky-500/15 text-sky-800 dark:text-sky-200',
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${cls}`}>{children}</span>;
}

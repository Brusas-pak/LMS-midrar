'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

type Panel = { tab: string; title: string; count: number; rows: number; body: ReactNode };

/**
 * Three lists side by side on a computer; on a phone one at a time, chosen with the buttons on top.
 * On a computer the cards always end on one line: the classes decide the height (with a least height
 * that grows with the side lists, up to 30rem) and the side lists scroll inside their own card.
 */
export function Board({ panels }: { panels: Panel[] }) {
  const [at, setAt] = useState(0);
  const least = `${Math.min(30, 9 + 5 * Math.max(...panels.slice(1).map((p) => p.rows)))}rem`;
  return (
    <div>
      <div className="mb-3 grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface p-1 xl:hidden">
        {panels.map((p, i) => (
          <button
            key={p.tab}
            type="button"
            aria-pressed={at === i}
            onClick={() => setAt(i)}
            className={`tap min-h-11 rounded-xl px-1 text-[13px] font-semibold ${at === i ? 'bg-brand text-[#1d1b19]' : 'text-muted hover:text-ink'}`}
          >
            {p.tab} <span className="text-xs font-medium">{p.count}</span>
          </button>
        ))}
      </div>
      <div style={{ '--least': least } as CSSProperties} className="grid gap-4 xl:min-h-[var(--least)] xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {panels.map((p, i) => (
          <section key={p.tab} className={`card min-w-0 flex-col overflow-hidden ${at === i ? 'flex' : 'hidden xl:flex'}`}>
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
              <h2 className="font-bold tracking-tight">{p.title}</h2>
              <span className="grid h-6 min-w-6 place-items-center rounded-full bg-brand-soft px-1.5 text-xs font-bold text-amber-800">{p.count}</span>
            </div>
            {i === 0 ? p.body : (
              <div className="relative min-h-0 flex-1">
                <div role="region" aria-label={p.title} tabIndex={0} className="[scrollbar-width:thin] xl:absolute xl:inset-0 xl:overflow-y-auto xl:overscroll-contain">{p.body}</div>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

/** "in 3 h", kept right while the page stays open. */
export function Until({ at, end, now }: { at: number; end: number; now: number }) {
  const [t, setT] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const min = Math.ceil((at - t) / 60_000);
  return <>{min > 0 ? (min < 60 ? `in ${min} min` : `in ${Math.floor(min / 60)} h`) : t < end ? 'Class time' : 'Over'}</>;
}

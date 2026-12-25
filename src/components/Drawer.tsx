'use client';

import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * The next step of anything you tap: slides in from the side with a small bounce, on phones from the bottom.
 * A native modal dialog, so focus stays inside, Escape closes it and nothing on the page can cover it.
 * Render it only while it is open; onClose runs after it has slid away.
 */
export function Drawer({ title, sub, icon, onClose, children, foot }: { title: ReactNode; sub?: ReactNode; icon?: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  const done = useRef(onClose);
  useEffect(() => {
    done.current = onClose;
  });
  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  const close = useCallback(() => {
    const d = box.current;
    if (!d || d.dataset.out) return;
    d.dataset.out = '1';
    // The slide out is CSS; this only waits for it (at once when the person asked for less motion).
    const wait = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 230;
    setTimeout(() => done.current(), wait);
  }, []);
  return (
    <dialog
      ref={box}
      className="drawer"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        const el = e.target as HTMLElement;
        if (el === box.current || el.closest('[data-close]')) close();
      }}
    >
      <div className="drawer-in">
        <div className="flex items-center gap-3 border-b border-line px-5 pb-4 pt-5">
          {icon && <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">{icon}</span>}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-snug tracking-tight" dir="auto">{title}</h2>
            {sub && <p className="text-sm text-muted" dir="auto">{sub}</p>}
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper transition hover:bg-line">
            <X size={17} />
          </button>
        </div>
        <div className="drawer-body flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        {foot && <div className="flex gap-2 border-t border-line px-5 py-4 [&>*]:flex-1">{foot}</div>}
      </div>
    </dialog>
  );
}

/** Small facts in a grid at the top of a drawer. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="mb-5 grid grid-cols-2 gap-2.5">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0 rounded-xl bg-paper px-3.5 py-2.5">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="break-words text-sm font-semibold tabular-nums" dir="auto">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

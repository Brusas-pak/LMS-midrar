'use client';

import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * One large, clear window for making or changing something: a title with its icon, the fields, and the buttons in a
 * row that never scrolls away (on a phone it comes up from the bottom). Mount it only while it is open.
 * `side` is shown beside the fields on a computer.
 */
export function Window({ icon, title, sub, size = 'm', busy = false, error, side, footer, onSubmit, onClose, children }: {
  icon: ReactNode;
  title: string;
  sub?: string;
  size?: 'm' | 'l';
  /** Saving: it cannot be closed now. */
  busy?: boolean;
  error?: string;
  side?: ReactNode;
  footer: ReactNode;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    // On a phone the keyboard would cover the window before it is seen.
    if (matchMedia('(hover: hover)').matches) d?.querySelector<HTMLElement>('[data-first]')?.focus();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={box}
      className="class-dialog"
      data-size={size}
      aria-labelledby={id}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // a file picker inside was closed
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        className="cd-in"
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!busy) onSubmit();
        }}
      >
        <header className="flex items-center gap-3.5 border-b border-line px-5 py-4 sm:px-7 sm:py-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-dark">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2 id={id} className="truncate text-xl font-bold tracking-tight">{title}</h2>
            {sub && <p className="text-sm text-muted">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-paper transition hover:bg-line"><X size={18} /></button>
        </header>
        <div className="cd-body">
          <div className="min-w-0 space-y-7 p-5 sm:p-7">{children}</div>
          {side && <aside className="cd-side">{side}</aside>}
        </div>
        <footer className="border-t border-line px-5 py-4 sm:px-7">
          {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">{footer}</div>
        </footer>
      </form>
    </dialog>
  );
}

/** Cancel and Save for a Window, with a line on the left saying what is missing or what will happen. */
export function WindowButtons({ hint, save, saving, busy, disabled, onClose }: { hint?: ReactNode; save: string; saving: string; busy: boolean; disabled?: boolean; onClose: () => void }) {
  return (
    <>
      <p role="status" className="w-full text-sm text-muted sm:w-auto sm:flex-1">{hint}</p>
      <button type="button" className="btn-ghost min-h-12 flex-1 px-5 sm:flex-none" onClick={onClose} disabled={busy}>Cancel</button>
      <button type="submit" className="btn-primary min-h-12 flex-[2] px-6 sm:flex-none" disabled={busy || disabled}>{busy ? saving : save}</button>
    </>
  );
}

/** A box of on/off rows. */
export const Switches = ({ children }: { children: ReactNode }) => <div className="divide-y divide-line rounded-2xl border border-line">{children}</div>;

export function Switch({ icon, on, onChange, label, hint }: { icon: ReactNode; on: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left">
      <span className={on ? 'text-brand-dark' : 'text-muted'}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-brand' : 'bg-line'}`}>
        <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-sm transition ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

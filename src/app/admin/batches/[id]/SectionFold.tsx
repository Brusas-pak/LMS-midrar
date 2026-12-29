'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** A section box whose content opens and closes when its header is clicked (buttons in the header still work). */
export function SectionFold({ title, count, defaultOpen, id, children }: { title: ReactNode; /** shown last in the header */ id?: ReactNode; count: number; defaultOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-line">
      <div
        className="flex cursor-pointer items-center gap-3 px-4 py-3"
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest('button, input, a, textarea')) setOpen(!open);
        }}
      >
        <button type="button" aria-expanded={open} aria-label={open ? 'Close section' : 'Open section'} onClick={() => setOpen(!open)} className="text-muted">
          <ChevronDown size={17} className={`transition ${open ? '' : '-rotate-90'}`} />
        </button>
        <div className="min-w-0 flex-1">{title}</div>
        <span className="site-only shrink-0 text-xs text-muted">{count} {count === 1 ? 'item' : 'items'}</span>
        {id}
      </div>
      {open && <div className="unfold">{children}</div>}
    </div>
  );
}

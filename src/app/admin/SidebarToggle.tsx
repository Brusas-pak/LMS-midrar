'use client';

import { useSyncExternalStore } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';

/**
 * Hides or shows the desktop sidebar. The state lives on <html data-nav>, set before paint from
 * localStorage (see the root layout), so a closed sidebar never flashes open on load. CSS does the slide.
 */
const read = () => document.documentElement.dataset.nav === 'closed';
const subscribe = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-nav'] });
  return () => o.disconnect();
};

export function SidebarToggle() {
  const closed = useSyncExternalStore(subscribe, read, () => false);
  const toggle = () => {
    const next = !closed;
    if (next) document.documentElement.dataset.nav = 'closed';
    else delete document.documentElement.dataset.nav;
    try {
      localStorage.setItem('nav', next ? 'closed' : 'open');
    } catch {}
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-controls="staff-nav"
      aria-expanded={!closed}
      aria-label={closed ? 'Show menu' : 'Hide menu'}
      title={closed ? 'Show menu' : 'Hide menu'}
      className="hidden h-9 w-9 place-items-center rounded-lg text-muted transition hover:bg-line/50 hover:text-ink md:grid"
    >
      {closed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
    </button>
  );
}

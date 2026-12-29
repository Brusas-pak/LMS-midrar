'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Every tap on a link answers at once: when its page is not there within a moment, a thin line runs along the top
 * until it is. JavaScript only sets one attribute on <html>; the line is CSS (.tap-bar in globals.css).
 */
export function TapBar() {
  const at = `${usePathname()}?${useSearchParams()}`;
  useEffect(() => {
    const html = document.documentElement;
    let soon: ReturnType<typeof setTimeout> | undefined, end: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(soon);
      clearTimeout(end);
      delete html.dataset.going;
    };
    const onClick = (e: MouseEvent) => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a') : null;
      if (!a?.href || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const to = new URL(a.href, location.href);
      if (to.origin !== location.origin || to.pathname.startsWith('/api/') || to.pathname + to.search === location.pathname + location.search) return;
      stop();
      soon = setTimeout(() => (html.dataset.going = '1'), 80);
      end = setTimeout(stop, 10_000); // a page that never comes
    };
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      delete html.dataset.view; // only for the first load (see layout.tsx)
      stop(); // the address changed: the page (or its loading shape) is here
    };
  }, [at]);
  return <div className="tap-bar" aria-hidden />;
}

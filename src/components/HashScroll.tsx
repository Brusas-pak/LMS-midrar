'use client';

import { useEffect } from 'react';

let firstPage = true;
let wentBack = 0;
if (typeof window !== 'undefined') window.addEventListener('popstate', () => (wentBack = Date.now()));

/**
 * Opening "/#welfare" from another page or a link: the sections stream in after the browser and the
 * router have already looked for it, so the page stays at the top or a little off. Waits for the
 * section, goes there, and holds it for a moment while the parts above it load.
 * Never moves a reader who has scrolled, touched or pressed a key, or who came back or reloaded.
 */
export function HashScroll() {
  useEffect(() => {
    const type = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
    const opened = firstPage && type === 'navigate';
    firstPage = false;
    let id = '';
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return; // a broken address is not a section
    }
    if (!id || Date.now() - wentBack < 1500 || (window.scrollY > 10 && !opened)) return;
    let landed = false;
    const added = new MutationObserver(go);
    const grown = new ResizeObserver(go);
    const taps = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'hashchange', 'popstate'] as const;
    const stop = () => {
      added.disconnect();
      grown.disconnect();
      clearTimeout(limit);
      taps.forEach((t) => window.removeEventListener(t, stop));
    };
    let limit = setTimeout(stop, 6000);
    function go() {
      const el = document.getElementById(id);
      if (!el || !el.offsetParent) return;
      el.scrollIntoView({ behavior: 'instant' });
      if (landed) return;
      landed = true;
      added.disconnect();
      clearTimeout(limit);
      limit = setTimeout(stop, 2000);
    }
    taps.forEach((t) => window.addEventListener(t, stop, { passive: true }));
    added.observe(document.body, { childList: true, subtree: true });
    grown.observe(document.body);
    return stop;
  }, []);
  return null;
}

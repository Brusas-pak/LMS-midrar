'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCw } from 'lucide-react';

const PULL = 72; // px to pull before letting go refreshes
const MAX = 110;

/**
 * Phone app only (html[data-app]): pull the page down from the very top to refresh it.
 * Not on a live class or an exam, and not when the touch starts in a text box, a dialog or a scrolled box.
 * It refreshes the page's data in place (router.refresh), so nothing typed elsewhere is lost.
 * JavaScript only follows the finger and sets one CSS variable; the look and motion are CSS.
 */
export function PullRefresh() {
  const router = useRouter();
  const [busy, startRefresh] = useTransition();
  const [pull, setPull] = useState(0);
  const from = useRef<number | null>(null);
  const dist = useRef(0);

  useEffect(() => {
    const blocked = (t: EventTarget | null) => {
      if (!document.documentElement.dataset.app) return true;
      if (/^\/(learn|admin\/batches)\/[^/]+\/(live|exam)\//.test(location.pathname)) return true;
      const el = t instanceof Element ? t : null;
      if (el?.closest('.class-dock')) return true;
      if (!el || el.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], dialog, [data-no-pull]')) return true;
      // A box of its own that is scrolled down: that box scrolls, the page does not refresh.
      for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return true;
      return false;
    };
    const down = (e: TouchEvent) => {
      from.current = window.scrollY <= 0 && e.touches.length === 1 && !blocked(e.target) ? e.touches[0].clientY : null;
      dist.current = 0;
    };
    const move = (e: TouchEvent) => {
      if (from.current === null) return;
      const dy = e.touches[0].clientY - from.current;
      if (dy <= 0 || window.scrollY > 0) {
        dist.current = 0;
        setPull(0);
        return;
      }
      dist.current = Math.min(MAX, dy * 0.5);
      setPull(dist.current);
    };
    const up = () => {
      if (from.current !== null && dist.current >= PULL) startRefresh(() => router.refresh());
      from.current = null;
      dist.current = 0;
      setPull(0);
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up, { passive: true });
    window.addEventListener('touchcancel', up, { passive: true });
    return () => {
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', up);
    };
  }, [router]);

  const shown = busy ? PULL : pull;
  return (
    <div
      aria-hidden={!busy}
      role="status"
      data-ready={pull >= PULL || undefined}
      data-busy={busy || undefined}
      className="pull-refresh app-only"
      style={{ '--pull': Math.round(shown) } as React.CSSProperties}
    >
      <span className="sr-only">{busy ? 'Refreshing' : ''}</span>
      <RotateCw size={18} />
    </div>
  );
}

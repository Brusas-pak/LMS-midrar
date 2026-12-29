'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { House } from 'lucide-react';
import { useWaiting } from './waiting';
import { TAB_GOING } from './StudentTabs';

export type Tab = { key: string; href: string; label: string; icon: typeof House; title?: string; badge?: true };

/** Where the pill stood last. The student pages each draw their own bar, so a new bar starts from here and glides on. */
let stood: number | null = null;
/** The tab whose page was open last, to know from which side the next page comes. */
let open: number | null = null;

const EDGE = 28; // px at the screen's sides that belong to the phone's own Back gesture
const HIDE = 28; // px scrolled down before the bar closes to a bubble
const SHOW = 10; // px scrolled up before it opens again

/** This touch must not turn the page: something under it moves sideways itself, or leaving would lose what was typed. */
function keepsTouch(el: Element) {
  if (el.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"], dialog, video, audio, iframe, canvas, .class-dock, [data-no-swipe]')) return true;
  if (document.querySelector('[aria-modal="true"], dialog[open]')) return true;
  if (!getSelection()?.isCollapsed) return true;
  if ([...document.querySelectorAll<HTMLTextAreaElement>('main textarea')].some((t) => t.offsetParent && t.value.trim())) return true;
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement)
    if (n.scrollWidth > n.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
  return false;
}

/**
 * The phone app's bottom tabs. The pill glides to the tapped tab; scrolling down closes the bar to one bubble with the
 * open tab's icon, and scrolling up (or a tap on the bubble) opens it. On the tabs' own pages a sideways swipe goes to
 * the next tab. JavaScript only decides (which tab, open or closed, how far the finger went); all movement is CSS.
 */
export function TabBar({ tabs, active }: { tabs: Tab[]; active: string }) {
  const router = useRouter();
  const path = usePathname();
  const url = `${path}?${useSearchParams()}`;
  const waiting = useWaiting();
  const nav = useRef<HTMLElement>(null);
  const [small, setSmall] = useState(false);
  // The tapped tab lights up at once, before its page arrives.
  const [going, setGoing] = useState<{ key: string; from: string } | null>(null);
  const shown = going?.from === url ? going.key : active;
  const at = tabs.findIndex((t) => t.key === shown);
  const here = tabs.findIndex((t) => t.key === active);
  const root = path === tabs[here].href.split('?')[0];

  // A page that never arrives (no internet): the pill goes back.
  useEffect(() => {
    if (!going) return;
    const t = setTimeout(() => setGoing(null), 8000);
    return () => clearTimeout(t);
  }, [going]);

  useLayoutEffect(() => {
    nav.current?.style.setProperty('--from', String(stood ?? at));
    stood = at;
  }, [at]);

  // The page comes in from the side it lies on.
  useEffect(() => {
    const before = open;
    open = here;
    if (before === null || before === here) return;
    const f = requestAnimationFrame(() => {
      const main = nav.current?.closest('.dash')?.querySelector<HTMLElement>('main');
      if (main) main.dataset.move = `${here > before ? 'next' : 'back'}${main.dataset.move?.endsWith('0') ? 1 : 0}`;
    });
    return () => cancelAnimationFrame(f);
  }, [here]);

  useEffect(() => {
    let last: number | null = null;
    let gone = 0; // how far in the present direction
    const onScroll = () => {
      const y = Math.max(0, window.scrollY);
      const d = last === null ? 0 : y - last;
      last = y;
      if (y < 40) return setSmall(false);
      if (!d) return;
      gone = Math.sign(d) === Math.sign(gone) ? gone + d : d;
      if (gone > HIDE) setSmall(true);
      else if (gone < -SHOW) setSmall(false);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      setSmall(false); // the next page starts with all tabs
      setGoing(null); // this bar may be shown again later (Next keeps left pages): it must not remember the old tap
    };
  }, [url]);

  useEffect(() => {
    if (!root) return;
    let from: { x: number; y: number; t: number; el: Element; side: boolean } | null = null;
    let dx = 0;
    const drag = (v: number | null) => {
      const s = nav.current;
      if (!s) return;
      s.toggleAttribute('data-drag', v !== null);
      if (v === null) s.style.removeProperty('--drag');
      else s.style.setProperty('--drag', v.toFixed(3));
    };
    const down = (e: TouchEvent) => {
      const p = e.touches[0];
      const ok = e.touches.length === 1 && document.documentElement.dataset.app && e.target instanceof Element && p.clientX > EDGE && p.clientX < window.innerWidth - EDGE;
      if (from?.side) drag(null);
      from = ok ? { x: p.clientX, y: p.clientY, t: e.timeStamp, el: e.target as Element, side: false } : null;
      dx = 0;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      dx = e.touches[0].clientX - from.x;
      const dy = e.touches[0].clientY - from.y;
      if (!from.side) {
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
        if (Math.abs(dx) < Math.abs(dy) * 1.6 || keepsTouch(from.el)) {
          from = null;
          return;
        }
        from.side = true;
      }
      const to = tabs[here + (dx < 0 ? 1 : -1)];
      const part = Math.max(-1, Math.min(1, -dx / (window.innerWidth * 0.55)));
      drag(to ? part : part * 0.12); // nothing on that side: it only gives a little
    };
    const up = (e: TouchEvent) => {
      if (!from?.side) return void (from = null);
      const quick = e.timeStamp - from.t < 350 && Math.abs(dx) > 48;
      const to = tabs[here + (dx < 0 ? 1 : -1)];
      from = null;
      drag(null);
      if (!to || !(quick || Math.abs(dx) > window.innerWidth * 0.3)) return;
      setGoing({ key: to.key, from: url });
      window.dispatchEvent(new CustomEvent(TAB_GOING, { detail: to.href }));
      router.push(to.href);
    };
    const cancel = () => {
      if (from?.side) drag(null);
      from = null;
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up, { passive: true });
    window.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      cancel();
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', cancel);
    };
  }, [root, url, here, tabs, router]);

  return (
    <nav
      ref={nav}
      aria-label="App"
      data-small={small || undefined}
      className="tab-dock app-only"
      style={{ '--count': tabs.length, '--at': at } as CSSProperties}
      onFocus={(e) => e.target.matches(':focus-visible') && setSmall(false)}
    >
      <div className="tab-bar">
        <i className="tab-pill" aria-hidden />
        {tabs.map(({ key, href, label, icon: Icon, badge }, i) => {
          const on = i === at;
          return (
            <Link
              key={key}
              href={href}
              className="tab"
              data-on={on || undefined}
              aria-current={key === active ? 'page' : undefined}
              aria-label={small && on ? 'Show all tabs' : undefined}
              style={{ '--i': i } as CSSProperties}
              onClick={(e) => {
                if (small) {
                  e.preventDefault();
                  setSmall(false);
                } else if (!e.ctrlKey && !e.metaKey && !e.shiftKey) setGoing({ key, from: url });
              }}
            >
              <span className="tab-icon">
                <Icon size={21} strokeWidth={on ? 2.4 : 2} aria-hidden />
                {badge && waiting > 0 && (
                  <span className="tab-count">
                    {waiting > 9 ? '9+' : waiting}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </span>
              <span className="tab-label">{label}</span>
            </Link>
          );
        })}
      </div>
      {small && waiting > 0 && !tabs[at].badge && <span className="tab-dot" aria-hidden />}
    </nav>
  );
}

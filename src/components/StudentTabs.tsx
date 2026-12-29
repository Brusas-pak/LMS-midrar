'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Skeleton } from './Skeleton';

/** A swipe has no link to press, so the tab bar says where it goes (TabBar.tsx). */
export const TAB_GOING = 'lms:tab-going';

const viewOf = (href: string) => {
  const u = new URL(href, location.href);
  return u.origin === location.origin && u.pathname === '/dashboard' ? (u.searchParams.get('view') ?? 'home') : null;
};

/**
 * Home, Courses, Explore and Reminders share one address (?view=), and Next leaves the old one standing until the
 * server has answered. So the tap itself shows the loading shape of the tab that is coming (phone app only: the
 * website shows one long page for most of them).
 */
export function StudentTabs({ children }: { children: ReactNode }) {
  const view = useSearchParams().get('view') ?? 'home';
  const [going, setGoing] = useState<{ to: string; from: string } | null>(null);
  const next = going?.from === view ? going.to : null;

  useEffect(() => {
    if (!document.documentElement.dataset.app) return;
    let end: ReturnType<typeof setTimeout> | undefined;
    const go = (href: string) => {
      const to = viewOf(href);
      if (!to || to === view) return;
      setGoing({ to, from: view });
      window.scrollTo(0, 0);
      clearTimeout(end);
      end = setTimeout(() => setGoing(null), 8000); // no internet: the old tab comes back
    };
    const onClick = (e: MouseEvent) => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a') : null;
      if (a?.href && !a.target) go(a.href);
    };
    const onSwipe = (e: Event) => go((e as CustomEvent<string>).detail);
    document.addEventListener('click', onClick);
    window.addEventListener(TAB_GOING, onSwipe);
    return () => {
      clearTimeout(end);
      setGoing(null); // Next keeps left pages: this one must not remember the tap
      document.removeEventListener('click', onClick);
      window.removeEventListener(TAB_GOING, onSwipe);
    };
  }, [view]);

  const shape = (v: string) => (v === 'reminders' ? 'reminders' : v === 'courses' || v === 'explore' ? 'courses' : 'home');
  return (
    <>
      {next && <Skeleton shape={shape(next)} />}
      <div hidden={!!next}>
        <Suspense key={view} fallback={<Skeleton shape={shape(view)} />}>{children}</Suspense>
      </div>
    </>
  );
}

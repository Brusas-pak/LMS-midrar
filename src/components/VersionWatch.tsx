'use client';

import { useEffect, useState } from 'react';
import { classOpen, useClassDock } from '@/lib/classDock';

const BUILD = process.env.APP_BUILD ?? '';
const EVERY_MS = 10_000;
// Pages where a sudden reload would hurt: a timed exam, a live class, a recording being watched.
const KEEP = /^\/learn\/[^/]+\/(exam|live|watch)\//;

/** Checks every 10 seconds whether a new version is live. If the visitor has typed nothing
 *  and is not in an exam, live class or video, the page reloads itself; otherwise a small
 *  bar offers the refresh, so nobody loses what they were doing. */
export function VersionWatch() {
  const [ready, setReady] = useState(false);
  const inClass = useClassDock().open !== null;

  useEffect(() => {
    if (!BUILD) return;
    let typed = false;
    let stopped = false;
    const onInput = () => {
      typed = true;
    };
    document.addEventListener('input', onInput, true);

    const busy = () => {
      const el = document.activeElement;
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement | null)?.isContentEditable;
      const playing = [...document.querySelectorAll('video, audio')].some((m) => !(m as HTMLMediaElement).paused);
      return typed || !!typing || playing || KEEP.test(location.pathname) || !!document.querySelector('iframe[allow*="camera"]');
    };

    const check = async () => {
      // In a live class nothing is offered at all: a refresh would drop the person out of it. It comes after the class.
      if (classOpen()) return;
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) return;
        const { v } = (await res.json()) as { v?: string };
        if (!v || v === BUILD) return;
        stopped = true;
        if (busy()) setReady(true);
        else location.reload();
      } catch {
        // Offline for a moment: try again on the next tick.
      }
    };

    const timer = window.setInterval(check, EVERY_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      document.removeEventListener('input', onInput, true);
    };
  }, []);

  if (!ready || inClass) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-4 z-[100] mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-3 rounded-full bg-night px-4 py-2 text-sm text-white shadow-lg">
      A new version of the site is ready.
      <button type="button" onClick={() => location.reload()} className="rounded-full bg-brand px-3 py-1 font-semibold">
        Refresh
      </button>
    </div>
  );
}

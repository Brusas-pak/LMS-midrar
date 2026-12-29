'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Download, Share, Smartphone, X } from 'lucide-react';

/** Registers the service worker (public/sw.js), only on the live site: notifications and the offline page. */
export function AppServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
  }, []);
  return null;
}

const HIDE_KEY = 'app-install-hidden-until';
const OLD_KEY = 'old-app-once';
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/i.test(navigator.userAgent);
const isOurApp = () => /AlMidrarApp/.test(navigator.userAgent);
const inOwnWindow = () => window.matchMedia('(display-mode: standalone)').matches;
const still = () => () => {};

type Mode = 'none' | 'android' | 'ios';
function readMode(): Mode {
  if (isOurApp() || inOwnWindow()) return 'none';
  try {
    if (Number(localStorage.getItem(HIDE_KEY) || 0) > Date.now()) return 'none';
  } catch {}
  return isIos() ? 'ios' : isAndroid() ? 'android' : 'none';
}

/** "Get the app" for a student in a phone's browser. Android: our own app. iPhone has no app yet, so its Home Screen way stays. */
export function InstallAppCard() {
  const [hidden, setHidden] = useState(false);
  const mode = useSyncExternalStore(still, readMode, () => 'none' as Mode);
  if (hidden || mode === 'none') return null;

  const later = () => {
    try {
      localStorage.setItem(HIDE_KEY, String(Date.now() + 30 * 86400_000));
    } catch {}
    setHidden(true);
  };

  return (
    <section className="card rise flex flex-wrap items-center gap-4 p-4" aria-label="Get the app">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
        <Smartphone size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold tracking-tight">Get the Al Midrar app</p>
        {mode === 'android' ? (
          <p className="text-sm text-muted">Your classes, exams and reminders in one app.</p>
        ) : (
          <p className="text-sm text-muted">
            In Safari tap <Share size={14} className="inline align-[-2px]" aria-label="Share" /> Share, then <span className="font-semibold text-ink">Add to Home Screen</span>.
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {mode === 'android' && <Link href="/download#android" className="btn-primary"><Download size={15} /> Get the app</Link>}
        <button type="button" className="btn-ghost px-3" onClick={later} aria-label="Not now">
          <X size={15} /> <span className="sr-only sm:not-sr-only">Not now</span>
        </button>
      </div>
    </section>
  );
}

/** The website installed from Chrome or Edge ("Add to Home screen"): the way before our Android app. A website cannot remove itself. */
function readOld(): '' | 'android' | 'computer' {
  if (isOurApp() || isIos() || !inOwnWindow() || location.pathname === '/download') return '';
  try {
    if (sessionStorage.getItem(OLD_KEY)) return '';
  } catch {}
  return isAndroid() ? 'android' : 'computer';
}

/** Shown in that old installed copy only: get the new app and remove this one. "Use it this once" so nobody misses a class. */
export function OldAppNotice() {
  const [closed, setClosed] = useState(false);
  const old = useSyncExternalStore(still, readOld, () => '' as const);
  if (!old || closed) return null;
  const once = () => {
    try {
      sessionStorage.setItem(OLD_KEY, '1');
    } catch {}
    setClosed(true);
  };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="old-app" className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-paper p-6 text-center">
      <div className="max-w-sm">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-brand-soft text-brand-dark"><Smartphone size={30} /></span>
        <h2 id="old-app" className="mt-5 text-2xl font-bold tracking-tight">This old app has ended</h2>
        {old === 'android' ? (
          <>
            <p className="mt-2 text-muted">Al Midrar now has its own Android app. Links from our emails open there too.</p>
            <ol className="mt-5 list-decimal space-y-2 pl-5 text-left text-sm">
              <li>Download and install the new app.</li>
              <li>Hold this old app&apos;s icon on your phone and choose <b>Uninstall</b> or <b>Remove</b>.</li>
            </ol>
            <a href="/download#android" onClick={once} className="btn-primary mt-6 min-h-12 w-full justify-center"><Download size={17} /> Get the new app</a>
          </>
        ) : (
          <p className="mt-2 text-muted">On a computer, please open the LMS in your browser. To remove this copy, open the ⋮ menu at the top of this window and choose <b>Uninstall</b>.</p>
        )}
        <button type="button" onClick={once} className="btn-ghost mt-3 min-h-11 w-full justify-center">Use it this once</button>
      </div>
    </div>
  );
}

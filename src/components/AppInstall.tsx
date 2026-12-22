'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';

/** Registers the service worker (public/sw.js), only on the live site, so the LMS can be installed. */
export function AppServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
  }, []);
  return null;
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

// Chrome/Edge/Samsung fire `beforeinstallprompt` once, early: keep it for the button, outside React.
let saved: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    saved = e as InstallEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    saved = null;
    listeners.forEach((l) => l());
  });
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const HIDE_KEY = 'app-install-hidden-until';
type Mode = 'none' | 'prompt' | 'ios';

function readMode(): Mode {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return 'none';
  try {
    if (Number(localStorage.getItem(HIDE_KEY) || 0) > Date.now()) return 'none';
  } catch {}
  if (saved) return 'prompt';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios ? 'ios' : 'none';
}

/** "Install the app" card for the student dashboard. Hidden once installed, or for 30 days after "Not now". */
export function InstallAppCard() {
  const [hidden, setHidden] = useState(false);
  const mode = useSyncExternalStore(subscribe, readMode, () => 'none' as Mode);
  if (hidden || mode === 'none') return null;

  const later = () => {
    try {
      localStorage.setItem(HIDE_KEY, String(Date.now() + 30 * 86400_000));
    } catch {}
    setHidden(true);
  };
  const install = async () => {
    if (!saved) return;
    await saved.prompt();
    await saved.userChoice.catch(() => null);
    saved = null;
    listeners.forEach((l) => l());
  };

  return (
    <section className="card rise flex flex-wrap items-center gap-4 p-4" aria-label="Install the app">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
        <Smartphone size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold tracking-tight">Get the Al Midrar app</p>
        {mode === 'prompt' ? (
          <p className="text-sm text-muted">Open your classes from your home screen in one tap. Free, no store needed.</p>
        ) : (
          <p className="text-sm text-muted">
            In Safari tap <Share size={14} className="inline align-[-2px]" aria-label="Share" /> Share, then <span className="font-semibold text-ink">Add to Home Screen</span>.
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {mode === 'prompt' && (
          <button type="button" className="btn-primary" onClick={install}>
            <Download size={15} /> Install app
          </button>
        )}
        <button type="button" className="btn-ghost px-3" onClick={later} aria-label="Not now">
          <X size={15} /> <span className="sr-only sm:not-sr-only">Not now</span>
        </button>
      </div>
    </section>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Download, Smartphone } from 'lucide-react';
import { GlassDialog } from './GlassDialog';
import { updateFor, type Release } from '@/lib/appRelease';
import { installedApp } from '@/lib/appNative';
import { classOpen, useClassDock } from '@/lib/classDock';

const KEY = 'app-update-later';
const DAY = 86400_000;
// Nothing pops up over an exam, a class or a recording, nor before sign-in.
const QUIET = /^\/(login|signup|download|learn\/[^/]+\/(exam|live|watch)\/)/;

/** "Later" holds for a day, and only for that version. */
function waits(code: number) {
  try {
    const [c, until] = (localStorage.getItem(KEY) ?? '').split(':').map(Number);
    return c === code && until > Date.now();
  } catch {
    return false;
  }
}

/** Inside our Android app only: a newer app is out that this phone can run. Looked at when the app opens and each time it comes back. */
export function AppUpdate() {
  const [next, setNext] = useState<Release | null>(null);
  const [started, setStarted] = useState(false);
  const inClass = useClassDock().open !== null;

  useEffect(() => {
    let on = true, timer: ReturnType<typeof setTimeout> | undefined;
    const look = async (tries = 0) => {
      clearTimeout(timer);
      if (document.visibilityState !== 'visible') return;
      const app = await installedApp();
      const found = app && updateFor(app);
      if (!on || !found || waits(found.code)) return;
      // Another popup, or a page that must not be disturbed: a little later.
      if (classOpen() || QUIET.test(location.pathname) || document.querySelector('[aria-modal="true"], dialog[open]')) {
        if (tries < 200) timer = setTimeout(() => look(tries + 1), 3000);
        return;
      }
      setNext(found);
    };
    timer = setTimeout(look, 2500);
    const back = () => void look();
    document.addEventListener('visibilitychange', back);
    return () => {
      on = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);

  const code = next?.code ?? 0;
  const later = useCallback(() => {
    try {
      localStorage.setItem(KEY, `${code}:${Date.now() + DAY}`);
    } catch {}
    setNext(null);
    setStarted(false);
  }, [code]);

  if (!next?.href || inClass) return null;
  return (
    <GlassDialog label="App update" icon={<Smartphone size={18} />} title="A new version is available" onClose={later}>
      <p className="text-sm">Please update the app to version <b>{next.version}</b> ({next.size}). It works on your phone, and you stay signed in.</p>
      <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm">
        <li>Tap <b>Update now</b>. The file downloads.</li>
        <li>Open it from your notifications or the Downloads folder.</li>
        <li>Tap <b>Update</b>. If your phone asks, allow it to install.</li>
      </ol>
      <a href={next.href} download onClick={() => setStarted(true)} className="btn-primary mt-5 min-h-12 w-full justify-center rounded-full">
        {started ? <><Check size={17} /> Download started. Tap to start again</> : <><Download size={17} /> Update now</>}
      </a>
      <button type="button" className="btn-ghost mt-2 min-h-11 w-full justify-center rounded-full" onClick={later}>{started ? 'Close' : 'Later'}</button>
    </GlassDialog>
  );
}

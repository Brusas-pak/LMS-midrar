'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

/** The app file for Android phones. Small: classes open inside it in the web window, chat and keyboard included. */
const APP = { href: '/app/AlMidrar-LMS-1.3.0.apk', version: '1.3.0', size: '3 MB', from: 8 };

type Seen = { version: number | null; here: 'phone' | 'app' | 'other' };

/** Browsers write "Android 10" for every phone in their usual name; the true version is only told when asked. */
async function look(): Promise<Seen> {
  if (document.documentElement.hasAttribute('data-app')) return { version: null, here: 'app' };
  const ua = navigator.userAgent;
  if (!/Android/i.test(ua)) return { version: null, here: 'other' };
  const hints = (navigator as unknown as { userAgentData?: { getHighEntropyValues: (k: string[]) => Promise<{ platformVersion?: string }> } }).userAgentData;
  const asked = await hints?.getHighEntropyValues(['platformVersion']).catch(() => undefined);
  const told = parseInt(asked?.platformVersion ?? '', 10);
  if (told) return { version: told, here: 'phone' };
  const m = /Android (\d+)/.exec(ua);
  return { version: m && !/Android 10; K\)/.test(ua) ? Number(m[1]) : null, here: 'phone' };
}

/** Reads this phone's Android version (nothing is sent or kept) and says which app fits it. */
export function AndroidApp() {
  const [seen, setSeen] = useState<Seen>({ version: null, here: 'other' });
  useEffect(() => {
    let on = true;
    look().then((s) => on && setSeen(s));
    return () => {
      on = false;
    };
  }, []);
  if (seen.here === 'app') return <p className="mt-6 rounded-2xl bg-brand-soft p-4 text-center text-sm font-semibold">You are using the app now.</p>;
  const tooOld = seen.version !== null && seen.version < APP.from;
  return (
    <div data-here={seen.here} className="mt-6 rounded-2xl border border-line bg-paper p-4 text-center">
      <p className="text-sm font-semibold" role="status">
        {tooOld ? `Your phone has Android ${seen.version}` : seen.version ? `Best for your phone (Android ${seen.version})` : 'The Android app'}
      </p>
      {tooOld ? (
        <p className="mt-1 text-sm text-muted">The app needs Android {APP.from} or newer. Add the web app to your Home screen instead, with the steps below. It has the same classes and exams.</p>
      ) : (
        <>
          <a href={APP.href} download className="btn-primary mt-3 min-h-12 w-full justify-center text-[15px]"><Download size={18} /> Download the app · {APP.size}</a>
          <p className="mt-2 text-xs text-muted">Version {APP.version}, for every phone with Android {APP.from} or newer. When your phone asks, allow your browser to install it.</p>
        </>
      )}
    </div>
  );
}

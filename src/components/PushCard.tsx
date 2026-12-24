'use client';

import { useEffect, useState, useTransition } from 'react';
import { Bell, BellOff, X } from 'lucide-react';
import { subscribePush, unsubscribePush } from '@/app/actions/push';

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
const HIDE_KEY = 'push-card-hidden-until';

function keyBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** What this browser can do. iPhone: only once the app is on the Home Screen (Apple's rule). */
type State = 'loading' | 'unsupported' | 'ios-install' | 'blocked' | 'off' | 'on';

async function readState(): Promise<State> {
  if (!KEY || !('serviceWorker' in navigator) || !('Notification' in window)) {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches;
    return ios && !standalone && KEY ? 'ios-install' : 'unsupported';
  }
  if (!('PushManager' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/**
 * `card`: the dashboard prompt ("Get reminders on your phone"), hidden once on or after "Not now".
 * `row`: the profile setting, to turn notifications on or off on this device.
 */
export function PushCard({ variant = 'card' }: { variant?: 'card' | 'row' }) {
  const [state, setState] = useState<State>('loading');
  const [hidden, setHidden] = useState(false);
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    readState().then((s) => live && setState(s)).catch(() => live && setState('unsupported'));
    try {
      if (variant === 'card' && Number(localStorage.getItem(HIDE_KEY) || 0) > Date.now()) queueMicrotask(() => live && setHidden(true));
    } catch {}
    return () => {
      live = false;
    };
  }, [variant]);

  const turnOn = () =>
    start(async () => {
      setMsg('');
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          setState(perm === 'denied' ? 'blocked' : 'off');
          return;
        }
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
        await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY) }));
        const r = await subscribePush(JSON.parse(JSON.stringify(sub)), navigator.userAgent.slice(0, 200));
        if (!r.ok) return setMsg(r.error || 'Could not turn on.');
        setState('on');
      } catch {
        setMsg('Could not turn on notifications in this browser.');
      }
    });

  const turnOff = () =>
    start(async () => {
      setMsg('');
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await unsubscribePush(sub.endpoint);
        await sub.unsubscribe().catch(() => false);
      }
      setState('off');
    });

  const later = () => {
    try {
      localStorage.setItem(HIDE_KEY, String(Date.now() + 14 * 86400_000));
    } catch {}
    setHidden(true);
  };

  if (variant === 'row') {
    if (state === 'loading' || state === 'unsupported') return null;
    return (
      <section className="card flex flex-wrap items-center justify-between gap-3 p-5" aria-label="Phone notifications">
        <div>
          <p className="text-sm font-semibold">Phone notifications</p>
          <p className="text-xs text-muted">
            {state === 'on' && 'On for this device. Classes, exams, results and letters.'}
            {state === 'off' && 'Off on this device.'}
            {state === 'blocked' && 'Blocked in this browser. Allow notifications for this site in the browser settings.'}
            {state === 'ios-install' && 'On iPhone, add the app to your Home Screen first, then turn this on there.'}
          </p>
          {msg && <p role="alert" className="mt-1 text-xs text-red-600">{msg}</p>}
        </div>
        {state === 'on' && (
          <button type="button" className="btn-ghost" disabled={pending} onClick={turnOff}>
            <BellOff size={15} /> Turn off
          </button>
        )}
        {state === 'off' && (
          <button type="button" className="btn-primary" disabled={pending} onClick={turnOn}>
            <Bell size={15} /> Turn on
          </button>
        )}
      </section>
    );
  }

  if (hidden || state !== 'off') return null;
  return (
    <section className="card rise flex flex-wrap items-center gap-4 p-4" aria-label="Phone notifications">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
        <Bell size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold tracking-tight">Get reminders on your phone</p>
        <p className="text-sm text-muted">Classes about to start, exams opening, results and your letter, as a notification.</p>
        {msg && <p role="alert" className="mt-1 text-xs text-red-600">{msg}</p>}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={turnOn}>
          <Bell size={15} /> {pending ? 'Turning on…' : 'Turn on'}
        </button>
        <button type="button" className="btn-ghost px-3" onClick={later} aria-label="Not now">
          <X size={15} /> <span className="sr-only sm:not-sr-only">Not now</span>
        </button>
      </div>
    </section>
  );
}

'use client';

import Link from 'next/link';
import { useEffect, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { classOpen, useClassDock } from '@/lib/classDock';
import type { Effect, OccasionShown } from '@/lib/occasion';

const SEEN = 'occasion-note';
const PREVIEW = 'occasion-preview';
/** The app can stay open for days: after this long in the background it counts as opened again. */
const AGAIN = 6 * 3600_000;
// Nothing falls over an exam, a class, a recording or a page made for printing and scanning.
const QUIET = /^\/(learn\/[^/]+\/(exam|live|watch)\/|download|verify|setup)/;

type Bit = { shape: number; style: CSSProperties };
type Show = { o: OccasionShown; bits: Bit[]; note: boolean; key: number };

/** The admin's preview: the same fall and the same note, on this screen only. */
export const previewOccasion = (o: OccasionShown) => window.dispatchEvent(new CustomEvent(PREVIEW, { detail: o }));

const COLOURS: Record<Effect, string[]> = {
  petals: ['#f7a8b8', '#f48a33', '#fbc9d2', '#ef7f95'],
  leaves: ['#f48a33', '#5f8f5a', '#f9b16f', '#86a97c'],
  moon: ['#e3b341', '#f4cf73', '#f48a33'],
  lanterns: ['#f48a33', '#d9a441', '#c2572b'],
  confetti: ['#f48a33', '#2f9e8f', '#e3b341', '#d95f76', '#5b8def'],
  none: [],
};

function fall(effect: Effect): Bit[] {
  if (effect === 'none' || matchMedia('(prefers-reduced-motion: reduce)').matches) return [];
  const colours = COLOURS[effect], n = effect === 'lanterns' ? 12 : innerWidth < 640 ? 22 : 34;
  const r = (a: number, b: number) => a + Math.random() * (b - a);
  return Array.from({ length: n }, (_, i) => ({
    shape: i,
    style: {
      // Spread evenly, then nudged, so they never fall in one bunch.
      left: `${((i + r(0.1, 0.9)) / n) * 100}%`,
      color: colours[i % colours.length],
      '--size': `${effect === 'lanterns' ? r(26, 44) : effect === 'confetti' ? r(7, 12) : r(13, 24)}px`,
      '--time': `${effect === 'lanterns' ? r(7, 9.5) : r(5, 8.5)}s`,
      '--wait': `${r(0, 2.6)}s`,
      '--sway': `${r(1.6, 2.8)}s`,
      '--drift': `${r(-5, 5)}rem`,
      '--turn': `${effect === 'lanterns' ? 0 : r(-420, 420)}deg`,
    } as CSSProperties,
  }));
}

function Shape({ effect, i }: { effect: Effect; i: number }) {
  if (effect === 'confetti') return <svg viewBox="0 0 10 10"><rect x="0" y={i % 2 ? 0 : 2.5} width="10" height={i % 2 ? 10 : 5} rx="1.5" fill="currentColor" /></svg>;
  if (effect === 'petals') return <svg viewBox="0 0 24 24"><path d="M12 1.5C18.5 6 21 12 17.6 18.2 16 21 14 22.4 12 22.4S8 21 6.4 18.2C3 12 5.5 6 12 1.5Z" fill="currentColor" /><path d="M12 6v12" stroke="#fff" strokeOpacity=".45" strokeWidth="1.2" strokeLinecap="round" /></svg>;
  if (effect === 'leaves') return <svg viewBox="0 0 24 24"><path d="M2 20C3 9 11 4 22 4 21 14 14 20 2 20Z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" /><path d="M2 20C8 15 12 12 16 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;
  if (effect === 'lanterns') return <svg viewBox="0 0 24 34"><path d="M12 0v6" stroke="currentColor" strokeWidth="1.4" /><path d="M7 10c0-3 2.2-4.5 5-4.5S17 7 17 10Z" fill="currentColor" /><path d="M5.5 11h13l1.5 6-3 9h-10l-3-9Z" fill="currentColor" /><path d="M8.5 13.5h7l.8 3.5-1.8 6.5h-5L7.7 17Z" fill="#ffe9b0" /><path d="M8 27h8v2H8zM12 29v5" stroke="currentColor" strokeWidth="1.2" fill="currentColor" /></svg>;
  return i % 3 === 0
    ? <svg viewBox="0 0 24 24"><path d="M16.5 2.5A10 10 0 1 0 21.5 16 8 8 0 1 1 16.5 2.5Z" fill="currentColor" /></svg>
    : <svg viewBox="0 0 24 24"><path d="M12 2l2.7 6.6 7.1.5-5.4 4.6 1.7 6.9L12 16.9l-6.1 3.7 1.7-6.9L2.2 9.1l7.1-.5Z" fill="currentColor" /></svg>;
}

const today = () => new Date().toLocaleDateString('en-CA');
function noteDue(id: number) {
  try {
    return localStorage.getItem(SEEN) !== `${id}:${today()}`;
  } catch {
    return true;
  }
}

/** For a few days chosen by the office: petals (or crescents, lanterns) when the LMS opens, and a small note once a day. */
export function Occasion() {
  const [show, setShow] = useState<Show | null>(null);
  const inClass = useClassDock().open !== null;

  useEffect(() => {
    let on = true, last = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const put = (o: OccasionShown, tries = 0) => {
      if (!on) return;
      if (document.visibilityState !== 'visible' || classOpen() || QUIET.test(location.pathname) || document.querySelector('[aria-modal="true"], dialog[open]')) {
        if (tries < 100) timer = setTimeout(() => put(o, tries + 1), 3000);
        return;
      }
      setShow({ o, bits: fall(o.effect), note: noteDue(o.id), key: Date.now() });
    };
    const look = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < AGAIN) return;
      last = Date.now();
      try {
        const r = await fetch('/api/occasion');
        const o = r.ok ? ((await r.json()).occasion as OccasionShown | null) : null;
        if (o) put(o);
      } catch {
        // Offline: nothing falls this time.
      }
    };
    timer = setTimeout(look, 1800);
    const preview = (e: Event) => {
      const o = (e as CustomEvent<OccasionShown>).detail;
      setShow({ o, bits: fall(o.effect), note: true, key: Date.now() });
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener(PREVIEW, preview);
    return () => {
      on = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener(PREVIEW, preview);
    };
  }, []);

  const key = show?.key;
  useEffect(() => {
    if (!key) return;
    // All have landed by then; they are taken out of the page.
    const t = setTimeout(() => setShow((s) => (s ? { ...s, bits: [] } : s)), 12_500);
    return () => clearTimeout(t);
  }, [key]);

  if (!show || inClass) return null;
  const { o, bits, note } = show;
  const close = () => {
    try {
      if (o.id > 0) localStorage.setItem(SEEN, `${o.id}:${today()}`);
    } catch {}
    setShow((s) => (s ? { ...s, note: false } : s));
  };
  const out = o.link.startsWith('https://');
  const words = o.button || 'Open';
  return (
    <>
      {bits.length > 0 && (
        <div className="occ-fall" data-effect={o.effect} aria-hidden key={show.key}>
          {bits.map((b) => <span key={b.shape} style={b.style}><i><Shape effect={o.effect} i={b.shape} /></i></span>)}
        </div>
      )}
      {note && (
        <div className="occ-note" role="status">
          {o.effect !== 'none' && (
            // The hidden extra: pressing the picture lets everything fall once more.
            <button type="button" className="occ-pic" style={{ color: COLOURS[o.effect][0] }} aria-label="Play it again" onClick={() => setShow((s) => (s ? { ...s, bits: fall(o.effect), key: Date.now() } : s))}>
              <Shape effect={o.effect} i={0} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-snug tracking-tight" dir="auto">{o.title}</p>
            {o.note && <p className="mt-0.5 text-sm text-muted" dir="auto">{o.note}</p>}
            {o.link && (out
              ? <a href={o.link} target="_blank" rel="noopener noreferrer" onClick={close} className="occ-go">{words}</a>
              : <Link href={o.link} onClick={close} className="occ-go">{words}</Link>)}
          </div>
          <button type="button" onClick={close} aria-label="Close" className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:text-ink"><X size={17} /></button>
        </div>
      )}
    </>
  );
}

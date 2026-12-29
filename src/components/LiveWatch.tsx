'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useClassDock } from '@/lib/classDock';

/**
 * Keeps "Live now" honest on a page that is already open: asks every 15 seconds how the class is, and draws the page
 * again when that is no longer what it shows (the teacher started or ended the class). One question per class,
 * however many places on the page show it; none while the page is out of sight.
 */
type Watch = { /** What the page was drawn with. */ page: string; shown: string; refresh: () => void };
const watched = new Map<number, Set<Watch>>();
let timer: ReturnType<typeof setInterval> | undefined;

async function ask(id: number) {
  if (document.visibilityState !== 'visible') return;
  try {
    const r = await fetch(`/api/live/${id}/status`, { cache: 'no-store' });
    const d = (await r.json()) as { ok: boolean; status?: string; final?: boolean };
    if (!d.ok || !d.status) return;
    const w = [...(watched.get(id) ?? [])].find((x) => x.shown !== d.status);
    if (!w) {
      if (d.final) watched.delete(id); // over for good: no more questions
      return;
    }
    // Once per change, even if the page's own answer comes a moment later.
    for (const x of watched.get(id) ?? []) {
      x.shown = d.status;
      // Drawn again from an older answer (another server copy): the next question must see that and try once more.
      setTimeout(() => (x.shown = x.page), 12_000);
    }
    w.refresh();
  } catch {}
}
const askAll = () => [...watched.keys()].slice(0, 4).forEach(ask);
const onShow = () => document.visibilityState === 'visible' && askAll();

export function LiveWatch({ id, status }: { id: number | string; status: string }) {
  const router = useRouter();
  const { left } = useClassDock();
  const n = Number(id);
  useEffect(() => {
    // An ended class is asked about too, until its time has passed: the teacher may start it again.
    if (status === 'upcoming') return;
    const w: Watch = { page: status, shown: status, refresh: () => router.refresh() };
    watched.set(n, (watched.get(n) ?? new Set()).add(w));
    if (!timer) {
      timer = setInterval(askAll, 15_000);
      document.addEventListener('visibilitychange', onShow);
    }
    // The page may have come with Zoom's last known answer: asked once properly right after.
    if (watched.get(n)?.size === 1) setTimeout(() => watched.has(n) && ask(n), 1500);
    return () => {
      watched.get(n)?.delete(w);
      if (!watched.get(n)?.size) watched.delete(n);
      if (watched.size) return;
      clearInterval(timer);
      timer = undefined;
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [n, status, router]);
  // Just out of this class: perhaps because the teacher ended it. Zoom needs a few seconds to say so.
  useEffect(() => {
    if (left !== n) return;
    const t = [1500, 5000, 10_000].map((ms) => setTimeout(() => ask(n), ms));
    return () => t.forEach(clearTimeout);
  }, [left, n]);
  return null;
}

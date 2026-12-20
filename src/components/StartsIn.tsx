'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

/** "Starts in 1:05:09", ticking each second; at zero the page reloads its data so Join appears. */
export function StartsIn({ at }: { at: string }) {
  const router = useRouter();
  const target = Date.parse(at);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let done = false;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (!done && t >= target) {
        done = true;
        router.refresh();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [target, router]);
  if (now === null || Number.isNaN(target)) return null;
  const left = Math.max(0, Math.floor((target - now) / 1000));
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <span className="mt-1.5 inline-flex rounded-md bg-brand/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-dark" role="timer" aria-label="Time until the class starts">
      {left === 0 ? 'Starting…' : `Starts in ${h > 0 ? `${h}:${pad(m)}` : m}:${pad(s)}`}
    </span>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

/** "Starts in 1:05:09" (or another `label`), ticking each second; at zero the page reloads its data so Join appears. With `zero` (the words once it has begun) it only counts, and only on the last day. */
export function StartsIn({ at, label = 'Starts in', className = 'mt-1.5 bg-brand/10 text-brand-dark', zero }: { at: string; label?: string; className?: string; zero?: string }) {
  const router = useRouter();
  const target = Date.parse(at);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let done = false;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (!done && !zero && t >= target) {
        done = true;
        router.refresh();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [target, router, zero]);
  if (now === null || Number.isNaN(target)) return null;
  const left = Math.max(0, Math.floor((target - now) / 1000));
  if (zero && left > 86_400) return null;
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${className}`} role="timer" aria-label="Time until the class starts">
      {left === 0 ? zero ?? (label.startsWith('Join') ? 'Opening…' : 'Starting…') : `${label} ${h > 0 ? `${h}:${pad(m)}` : m}:${pad(s)}`}
    </span>
  );
}

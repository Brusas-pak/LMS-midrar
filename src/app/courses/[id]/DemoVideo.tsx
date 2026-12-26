'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Play, Volume2 } from 'lucide-react';
import type { Demo } from '@/lib/demo';

/**
 * The course's demo videos in place of its poster, each with the title given to it in the LMS. The first one plays by
 * itself without sound while it is on screen; a tap starts it from the beginning with sound and controls. For people who
 * ask for less motion or less data it waits for that tap.
 */
export function DemoVideo({ videos, poster }: { videos: Demo[]; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(videos[0]);
  const [sound, setSound] = useState(false);

  useEffect(() => {
    const v = ref.current;
    const saves = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!v || sound || saves || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.5 });
    io.observe(v);
    return () => io.disconnect();
  }, [sound]);

  /** Always from a tap, so the browser allows the sound. */
  const listen = (d: Demo) => {
    // Drawn at once, so the new video is in place before it is told to play.
    flushSync(() => {
      setOn(d);
      setSound(true);
    });
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    v.currentTime = 0;
    v.play().catch(() => {});
  };

  return (
    <section id="demo" className="scroll-mt-24" aria-label="Free demo">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <video
          ref={ref}
          src={`/api/demo/${on.id}`}
          poster={poster}
          muted={!sound}
          loop={!sound}
          controls={sound}
          playsInline
          preload="metadata"
          controlsList="nodownload"
          aria-label={on.title}
          className="absolute inset-0 h-full w-full object-contain"
        />
        {!sound && (
          <button type="button" onClick={() => listen(on)} className="group absolute inset-0" aria-label={`Play “${on.title}” with sound`}>
            <span className="absolute bottom-3 left-3 flex min-h-9 items-center gap-1.5 rounded-full bg-black/65 px-3.5 text-xs font-semibold text-white transition group-hover:bg-brand">
              <Volume2 size={15} aria-hidden /> Tap for sound
            </span>
          </button>
        )}
      </div>
      <p className="mt-3 flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-ink">Free demo</span>
        <span className="min-w-0 font-semibold [overflow-wrap:anywhere]" dir="auto">{on.title}</span>
      </p>
      {videos.length > 1 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {videos.map((d) => (
            <li key={d.id} className="max-w-full">
              <button type="button" onClick={() => listen(d)} aria-pressed={d.id === on.id} className={`flex min-h-11 max-w-full items-center gap-2 rounded-full border px-4 text-sm font-semibold transition hover:border-brand ${d.id === on.id ? 'border-brand bg-brand-soft' : 'border-line bg-surface'}`}>
                <Play size={14} className="shrink-0" aria-hidden /> <span className="truncate" dir="auto">{d.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

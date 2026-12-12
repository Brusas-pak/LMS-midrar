'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Maximize2 } from 'lucide-react';

/**
 * The Zoom client runs in its own frame (/zoom/meeting.html): it needs React 18 and its own page styles,
 * so it is kept apart from the site. The frame tells us when the student leaves.
 */
export function LiveFrame({ activityId, backHref }: { activityId: number; backHref: string }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(false);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.source !== 'lms-zoom') return;
      if (e.data.type === 'left') setLeft(true);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  if (left) {
    return (
      <div className="card flex flex-wrap items-center justify-between gap-3 p-6">
        <p className="text-sm">You left the class.</p>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" onClick={() => setLeft(false)}>
            Join again
          </button>
          <button type="button" className="btn-primary" onClick={() => router.push(backHref)}>
            Back to course
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={box} className="relative overflow-hidden rounded-2xl bg-[#1f1f1f]">
      <iframe
        src={`/zoom/meeting.html?a=${activityId}`}
        title="Live class"
        allow="camera; microphone; display-capture; fullscreen; autoplay; clipboard-write"
        allowFullScreen
        className="block h-[calc(100dvh-11rem)] min-h-[420px] w-full border-0"
      />
      <button
        type="button"
        title="Full screen"
        onClick={() => box.current?.requestFullscreen?.()}
        className="absolute right-2 top-2 rounded-lg bg-black/40 p-1.5 text-white/80 hover:text-white"
      >
        <Maximize2 size={16} />
      </button>
    </div>
  );
}

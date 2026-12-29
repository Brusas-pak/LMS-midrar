'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Video } from 'lucide-react';
import { openClass, useClassDock } from '@/lib/classDock';
import { useZoomScreensTest } from '@/lib/appNative';
import { Stage, type StageInfo } from './Stage';

/**
 * A student's way into a live class: the opening screen waits until the teacher starts, then shows the Join button.
 * It never opens by itself (the student may not be ready to be heard). The class opens over this page (see ClassDock) and stays open while the student looks at other pages. Never the Zoom Workplace app
 * and never a second tab, so one student is in a class once.
 */
export function StudentLive({ activityId, batchId, info, tester = false }: { activityId: number; batchId: string; info: StageInfo; tester?: boolean }) {
  const router = useRouter();
  const { open, left } = useClassDock();
  const [waiting, setWaiting] = useState(info.state !== 'live');
  const mine = open?.id === activityId;
  const other = open && !mine ? open : null;
  const wasIn = left === activityId;
  const canTest = useZoomScreensTest() && tester;
  const join = (zoomScreens = false) => openClass({ id: activityId, title: info.title, href: `/learn/${batchId}/live/${activityId}`, back: `/learn/${batchId}`, staff: false, zoomScreens });

  // Zoom emails the teacher for every early join, so nobody enters Zoom before the class starts.
  useEffect(() => {
    if (mine) return;
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch(`/api/live/${activityId}/status`, { cache: 'no-store' });
        const d = await r.json();
        if (stop) return;
        if (d.status === 'live' || d.status === 'waiting') setWaiting(d.status === 'waiting');
        else if (d.status === 'ended') router.refresh();
      } catch {}
    };
    const onShow = () => {
      if (document.visibilityState === 'visible') check();
    };
    // Also while it is on: when the teacher ends it, "Live now" and the button go. Just out of it: asked sooner.
    const soon = wasIn ? [1500, 5000].map((ms) => setTimeout(check, ms)) : [];
    const t = setInterval(check, waiting ? 8000 : 12_000);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      stop = true;
      clearInterval(t);
      soon.forEach(clearTimeout);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [waiting, mine, wasIn, activityId, router]);

  return (
    <Stage info={{ ...info, state: waiting ? info.state : 'live' }}>
      <div role="status" className="flex flex-col items-center gap-3">
        {waiting && wasIn ? (
          <>
            <p className="font-semibold">The class is over</p>
            <p className="max-w-sm text-sm text-white/70">The teacher has ended it. If it starts again, the Join button comes back here.</p>
          </>
        ) : waiting ? (
          <>
            <p className="font-semibold">Waiting for the teacher to start</p>
            <p className="max-w-sm text-sm text-white/70">Keep this page open. The Join button comes here as soon as the class starts.</p>
          </>
        ) : other ? (
          <p className="max-w-sm text-sm text-white/80">You are in another class now: {other.title}. Leave it first to join this one.</p>
        ) : (
          <>
            {wasIn && <p className="text-sm text-white/80">You left the class.</p>}
            <button type="button" onClick={() => join()} className="btn-primary px-7 py-3 text-base">
              <Video size={18} /> {wasIn ? 'Join again' : 'Join the class'}
            </button>
            {canTest && <button type="button" onClick={() => join(true)} className="stage-ghost">Test Zoom&apos;s own screens</button>}
            {!wasIn && <p className="max-w-sm text-sm text-white/70">The class has started. When asked, allow the microphone so you can speak.</p>}
          </>
        )}
      </div>
    </Stage>
  );
}

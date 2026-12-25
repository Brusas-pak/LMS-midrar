'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Video } from 'lucide-react';
import { openClass, useClassDock } from '@/lib/classDock';
import { Stage, type StageInfo } from './Stage';

/**
 * A student's way into a live class: the opening screen waits until the teacher starts, then the class opens over
 * this page (see ClassDock) and stays open while the student looks at other pages. Never the Zoom Workplace app
 * and never a second tab, so one student is in a class once.
 */
export function StudentLive({ activityId, batchId, info }: { activityId: number; batchId: string; info: StageInfo }) {
  const router = useRouter();
  const { open, left } = useClassDock();
  const [waiting, setWaiting] = useState(info.state !== 'live');
  const mine = open?.id === activityId;
  const other = open && !mine ? open : null;
  const wasIn = left === activityId;
  const join = () => openClass({ id: activityId, title: info.title, href: `/learn/${batchId}/live/${activityId}`, back: `/learn/${batchId}`, staff: false });

  // The class is on: go in by itself, unless the student has just left it.
  useEffect(() => {
    if (waiting || mine || other || wasIn) return;
    const t = setTimeout(() => openClass({ id: activityId, title: info.title, href: `/learn/${batchId}/live/${activityId}`, back: `/learn/${batchId}`, staff: false }), 700);
    return () => clearTimeout(t);
  }, [waiting, mine, other, wasIn, activityId, batchId, info.title]);

  // Zoom emails the teacher for every early join, so nobody enters Zoom before the class starts.
  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch(`/api/live/${activityId}/status`, { cache: 'no-store' });
        const d = await r.json();
        if (stop) return;
        if (d.status === 'live') setWaiting(false);
        else if (d.status === 'ended') router.refresh();
      } catch {}
    };
    const onShow = () => {
      if (document.visibilityState === 'visible') check();
    };
    const t = setInterval(check, 15000);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [waiting, activityId, router]);

  return (
    <Stage info={{ ...info, state: waiting ? info.state : 'live' }}>
      <div role="status" className="flex flex-col items-center gap-3">
        {waiting ? (
          <>
            <p className="font-semibold">Waiting for the teacher to start</p>
            <p className="max-w-sm text-sm text-white/70">Keep this page open. You join by yourself as soon as the class starts.</p>
          </>
        ) : other ? (
          <p className="max-w-sm text-sm text-white/80">You are in another class now: {other.title}. Leave it first to join this one.</p>
        ) : (
          <>
            {wasIn && <p className="text-sm text-white/80">You left the class.</p>}
            <button type="button" onClick={join} className="btn-primary px-7 py-3 text-base">
              <Video size={18} /> {wasIn ? 'Join again' : 'Join the class'}
            </button>
            {!wasIn && <p className="max-w-sm text-sm text-white/70">Opening the class… When asked, allow the microphone so you can speak.</p>}
          </>
        )}
      </div>
    </Stage>
  );
}

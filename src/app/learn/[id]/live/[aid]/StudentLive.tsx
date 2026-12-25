'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Hourglass, Video } from 'lucide-react';

/**
 * A student's way into a live class: wait here until the teacher starts, then the class opens in this same
 * tab (or app screen), full size. Never the Zoom Workplace app and never a second tab, so one student is in
 * a class once. This page is replaced in the history, so Back leads to the course and not in again.
 */
export function StudentLive({ activityId, batchId, mustWait }: { activityId: number; batchId: string; mustWait: boolean }) {
  const router = useRouter();
  const [waiting, setWaiting] = useState(mustWait);
  const url = `/zoom/meeting.html?a=${activityId}&b=${encodeURIComponent(batchId)}`;

  useEffect(() => {
    if (!waiting) {
      const t = setTimeout(() => window.location.replace(url), 300);
      return () => clearTimeout(t);
    }
    // Zoom emails the teacher for every early join, so nobody enters Zoom before the class starts.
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
  }, [waiting, activityId, router, url]);

  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center" role="status">
      <span className={`grid h-14 w-14 place-items-center rounded-full ${waiting ? 'bg-amber-50 text-amber-600' : 'bg-brand/10 text-brand-dark'}`}>
        {waiting ? <Hourglass size={26} className="animate-pulse" /> : <Video size={26} />}
      </span>
      <p className="font-semibold">{waiting ? 'Waiting for the teacher to start the class' : 'Opening the class…'}</p>
      <p className="max-w-sm text-sm text-muted">
        {waiting ? 'Keep this page open. You will join automatically as soon as the class starts.' : 'It opens here, full screen. When asked, allow the microphone so you can hear and speak.'}
      </p>
      {!waiting && (
        <a href={url} className="btn-primary">
          <Video size={16} /> Join the class
        </a>
      )}
    </div>
  );
}

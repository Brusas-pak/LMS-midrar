'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExternalLink, Hourglass, Maximize2, MonitorPlay, Smartphone, Video } from 'lucide-react';

/** This browser's random id (same one the Zoom page uses): one device per student per class. */
function deviceId() {
  try {
    let d = localStorage.getItem('lms.device') || '';
    if (!/^[A-Za-z0-9-]{8,64}$/.test(d)) {
      d = crypto.randomUUID();
      localStorage.setItem('lms.device', d);
    }
    return d;
  } catch {
    return '';
  }
}

/**
 * Staff only (students: StudentLive.tsx).
 * The Zoom client runs in its own frame (/zoom/meeting.html): it needs React 18 and its own page styles,
 * so it is kept apart from the site. The frame tells us when the student leaves.
 */
export function LiveFrame({ activityId, backHref, mustWait }: { activityId: number; backHref: string; mustWait: boolean }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(false);
  const [waiting, setWaiting] = useState(mustWait);
  // The Zoom Workplace app comes first; the in-page client is the fallback.
  const [inPage, setInPage] = useState(false);
  const [appMsg, setAppMsg] = useState('');
  const tried = useRef(false);
  // 'busy': open on another device; 'kicked': another device took it over. takeover asks to move it here.
  const [device, setDevice] = useState<'' | 'busy' | 'kicked'>('');
  const [takeover, setTakeover] = useState(false);
  const [frameKey, setFrameKey] = useState(0);
  // The browser class opens in its own tab, so Zoom fills the whole window. 'open' / 'closed' track that tab.
  const tab = useRef<Window | null>(null);
  const [tabState, setTabState] = useState<'' | 'open' | 'closed'>('');

  const openTab = (move = false) => {
    const url = `/zoom/meeting.html?a=${activityId}${move ? '&t=1' : ''}`;
    if (!move && tab.current && !tab.current.closed) {
      tab.current.focus();
      return;
    }
    const w = window.open(url, `lms-class-${activityId}`);
    if (!w) {
      // Pop-ups blocked: run the class inside this page instead.
      if (move) setTakeover(true);
      setInPage(true);
      return;
    }
    tab.current = w;
    setTabState('open');
  };

  useEffect(() => {
    if (tabState !== 'open') return;
    const t = setInterval(() => {
      if (tab.current?.closed) setTabState('closed');
    }, 1500);
    return () => clearInterval(t);
  }, [tabState]);

  const openApp = async (move = false) => {
    setAppMsg('');
    try {
      const r = await fetch(`/api/live/${activityId}/app`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device: deviceId(), takeover: move }),
      });
      const d = await r.json();
      if (d.busy) return setDevice('busy');
      if (!d.ok) return setAppMsg(d.error || 'Could not open the class.');
      setDevice('');
      if (d.url.startsWith('zoommtg://') || d.url.startsWith('/api/live/') || /^https:\/\/([a-z0-9-]+\.)*zoom\.us\//.test(d.url)) window.location.href = d.url;
    } catch {
      setAppMsg('Connection problem. Try again.');
    }
  };

  // Once the class can be joined, try the app by itself one time.
  useEffect(() => {
    if (waiting || inPage || tried.current) return;
    // Marked inside the timer: if React runs this effect again, the cleared timer is simply set again.
    const t = setTimeout(() => {
      tried.current = true;
      openApp();
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, inPage]);

  // Wait here, not inside Zoom, until the teacher starts (Zoom emails the host for every early join).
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
    const t = setInterval(check, 15000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [waiting, activityId, router]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.source !== 'lms-zoom') return;
      if (e.data.type === 'left') setLeft(true);
      if (e.data.type === 'busy') setDevice('busy');
      if (e.data.type === 'kicked') setDevice('kicked');
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  if (waiting) {
    return (
      <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-amber-50 text-amber-600">
          <Hourglass size={26} className="animate-pulse" />
        </span>
        <p className="font-semibold">Waiting for the teacher to start the class</p>
        <p className="max-w-sm text-sm text-muted">Keep this page open. You will join automatically as soon as the class starts.</p>
      </div>
    );
  }

  if (device) {
    return (
      <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-amber-50 text-amber-600">
          <Smartphone size={26} />
        </span>
        <p className="font-semibold">{device === 'kicked' ? 'This class was opened on another device.' : 'This class is already open on another device.'}</p>
        <p className="max-w-md text-sm text-muted">
          You can be in a class on one device only. To continue here, move the class to this device (the other one is closed from the portal; a Zoom app there must be closed by hand).
        </p>
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            setDevice('');
            if (tabState) openTab(true);
            else if (inPage) {
              setTakeover(true);
              setLeft(false);
              setFrameKey((k) => k + 1);
            } else openApp(true);
          }}
        >
          <Smartphone size={16} /> Use this device
        </button>
        {appMsg && <p className="text-sm text-red-600">{appMsg}</p>}
      </div>
    );
  }

  if (tabState && !inPage) {
    return (
      <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-brand/10 text-brand-dark">
          <ExternalLink size={26} />
        </span>
        <p className="font-semibold">{tabState === 'open' ? 'The class is open in a new tab.' : 'The class tab was closed.'}</p>
        <p className="max-w-md text-sm text-muted">
          {tabState === 'open' ? 'Zoom fills that whole tab. Close it when the class is over to come back here.' : 'Join again whenever you like.'}
        </p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary" onClick={() => openTab()}>
            <ExternalLink size={16} /> {tabState === 'open' ? 'Go to the class tab' : 'Join again'}
          </button>
          <button type="button" className="btn-ghost" onClick={() => router.push(backHref)}>
            Back
          </button>
        </div>
      </div>
    );
  }

  if (!inPage) {
    return (
      <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-brand/10 text-brand-dark">
          <Video size={26} />
        </span>
        <p className="font-semibold">Opening the class in the Zoom Workplace app…</p>
        <p className="max-w-md text-sm text-muted">If your browser asks, choose &ldquo;Open Zoom Meetings&rdquo;. No Zoom app on this device? Join right here in the browser.</p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary" onClick={() => openApp()}>
            <Video size={16} /> Open in Zoom Workplace
          </button>
          <button type="button" className="btn-ghost" onClick={() => openTab()}>
            <MonitorPlay size={16} /> Join in the browser
          </button>
        </div>
        {appMsg && <p className="text-sm text-red-600">{appMsg}</p>}
      </div>
    );
  }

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
        key={frameKey}
        src={`/zoom/meeting.html?a=${activityId}${takeover ? '&t=1' : ''}`}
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

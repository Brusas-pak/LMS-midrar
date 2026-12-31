'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Expand, LogOut, Maximize2, Minimize2, NotebookPen, Smartphone } from 'lucide-react';
import { classClosed, classHands, classPhase, takeClassHere, useClassDock } from '@/lib/classDock';
import { ZOOM_SCREENS, classInApp, sendAppCrash, zoomInApp } from '@/lib/appNative';
import { NativeClass } from './NativeClass';
import { NotesBubble } from './NotesBubble';

/** Width of the small window; the class inside keeps its full size and is only drawn smaller, so Zoom never re-lays itself out. */
const miniWidth = () => (window.innerWidth < 640 ? 132 : 320);

/**
 * The live class window. Zoom runs in one frame that is never removed while the student moves around the portal:
 * on the class page it fills the screen, on every other page it is a small window in a corner (drag it to another
 * corner; a tap brings the class back).
 */
function Dock() {
  const { open, web } = useClassDock();
  // On every page until it is done: the app may have opened on the sign-in page, where nothing can be sent.
  const path = usePathname();
  useEffect(sendAppCrash, [path]);
  // A class opens only on a press or a countdown in the browser, so the server never draws either window.
  return open && !web && ZOOM_SCREENS && zoomInApp() ? <NativeClass key={open.id} open={open} /> : <WebDock />;
}

function WebDock() {
  const { open, phase, takeover, turn } = useClassDock();
  const path = usePathname();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [corner, setCorner] = useState('br');
  const [asking, setAsking] = useState(false);
  const [notes, setNotes] = useState(false);
  const full = !!open && path === open.href;

  const leave = () => {
    setAsking(false);
    // Zoom leaves properly first (so the teacher does not see a frozen name), then the window closes.
    frame.current?.contentWindow?.postMessage({ source: 'lms-dock', op: 'leave' }, location.origin);
    setTimeout(classClosed, 1800);
  };

  const isOpen = !!open;
  useEffect(() => (isOpen ? classHands({ leave }) : undefined), [isOpen]);

  useEffect(() => {
    if (!open) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow || e.data?.source !== 'lms-zoom') return;
      if (e.data.type === 'joined') classPhase('in');
      else if (e.data.type === 'busy') classPhase('busy');
      else if (e.data.type === 'kicked') classPhase('kicked');
      else if (e.data.type === 'left') classClosed();
    };
    // Closing the tab or a full reload would end the class: the browser asks first.
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    const size = () => box.current?.style.setProperty('--s', String(miniWidth() / window.innerWidth));
    size();
    window.addEventListener('message', onMsg);
    window.addEventListener('beforeunload', ask);
    window.addEventListener('resize', size);
    return () => {
      window.removeEventListener('message', onMsg);
      window.removeEventListener('beforeunload', ask);
      window.removeEventListener('resize', size);
    };
  }, [open]);

  // Our Android app keeps the class running behind the home screen while this is on.
  const running = !!open && phase === 'in';
  const title = open?.title ?? '';
  useEffect(() => {
    if (!running) return;
    classInApp(true, title);
    return () => classInApp(false);
  }, [running, title]);

  // Signed out: the class goes too.
  const out = !!open && /^\/(login|signup)/.test(path);
  useEffect(() => {
    if (out) classClosed();
  }, [out]);

  // A phone's keyboard covers the page without making it smaller: the class shrinks to the part still seen, so the chat box stays above it.
  useEffect(() => {
    const vv = window.visualViewport, el = box.current;
    if (!full || !vv || !el) return;
    const fit = () => {
      const keys = vv.scale < 1.05 && Math.max(window.innerHeight, document.documentElement.clientHeight) - vv.height > 120;
      if (!keys) return void delete el.dataset.keys;
      el.style.setProperty('--vh', `${vv.height}px`);
      el.style.setProperty('--vt', `${vv.offsetTop}px`);
      el.dataset.keys = '1';
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      delete el.dataset.keys;
    };
  }, [full]);

  // The page behind the full class does not scroll.
  useEffect(() => {
    if (!full) return;
    document.documentElement.dataset.class = 'full';
    return () => void delete document.documentElement.dataset.class;
  }, [full]);

  if (!open) return null;
  const stuck = phase === 'busy' || phase === 'kicked';
  const writes = open.me && !open.staff && !stuck && (phase === 'in' || notes) ? open.me : 0;
  return (
    <>
    <div
      ref={box}
      className="class-dock"
      data-mode={full ? 'full' : 'mini'}
      data-corner={corner}
      role="region"
      aria-label={`Live class: ${open.title}`}
      onPointerDown={(e) => {
        if (full || (e.target as Element).closest('[data-stay]')) return;
        drag.current = { x: e.clientX, y: e.clientY, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 8) return;
        d.moved = true;
        e.currentTarget.style.translate = `${dx}px ${dy}px`;
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        e.currentTarget.style.translate = '';
        if (!d.moved) return router.push(open.href);
        setCorner((e.clientY < window.innerHeight / 2 ? 't' : 'b') + (e.clientX < window.innerWidth / 2 ? 'l' : 'r'));
      }}
      onPointerCancel={(e) => {
        drag.current = null;
        e.currentTarget.style.translate = '';
      }}
    >
      <div className="class-bar">
        {phase === 'in' ? <span className="live-dot shrink-0" /> : <span className="h-2 w-2 shrink-0 rounded-full bg-white/40" />}
        <span className="min-w-0 flex-1 truncate" dir="auto">{open.title}</span>
        {full ? (
          <>
            {writes > 0 && <button type="button" data-stay aria-pressed={notes} title="Write class notes" onClick={() => setNotes(!notes)}><NotebookPen size={16} /> <span className="hidden sm:inline">Notes</span></button>}
            <button type="button" data-stay onClick={() => router.push(open.back)} title="Keep the class in a small window">
              <Minimize2 size={16} /> <span className="hidden sm:inline">Browse the portal</span>
            </button>
            <button
              type="button"
              data-stay
              className="site-only"
              aria-label="Full screen"
              title="Full screen"
              onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.())}
            >
              <Maximize2 size={16} />
            </button>
          </>
        ) : (
          <button type="button" data-stay aria-label="Back to the class" title="Back to the class" onClick={() => router.push(open.href)}>
            <Expand size={15} />
          </button>
        )}
        <button type="button" data-stay className="leave" aria-label="Leave the class" title="Leave the class" onClick={() => setAsking(true)}>
          <LogOut size={15} /> {full && <span className="hidden sm:inline">Leave</span>}
        </button>
      </div>
      <div className="class-view">
        <iframe
          key={turn}
          ref={frame}
          src={`/zoom/meeting.html?a=${open.id}${takeover ? '&t=1' : ''}`}
          title="Live class"
          allow="camera; microphone; display-capture; fullscreen; autoplay; clipboard-write; screen-wake-lock"
          allowFullScreen
        />
        {(stuck || asking) && (
          <div data-stay className="class-ask" role="alertdialog" aria-label={asking ? 'Leave the class?' : 'Open on another device'}>
            {asking ? (
              <>
                <b>Leave the class?</b>
                {full && <p>You can join again while it is on.</p>}
                <span>
                  <button type="button" onClick={() => setAsking(false)}>Stay</button>
                  <button type="button" className="go" onClick={leave}>Leave</button>
                </span>
              </>
            ) : (
              <>
                {full && <Smartphone size={28} className="text-brand" />}
                <b>{phase === 'kicked' ? 'Opened on another device' : 'Already open on another device'}</b>
                {full && <p>You can be in a class on one device only. Move it here to go on; the other device is closed.</p>}
                <span>
                  <button type="button" onClick={classClosed}>Close</button>
                  <button type="button" className="go" onClick={takeClassHere}>Use this device</button>
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
    {writes > 0 && <NotesBubble key={open.id} me={writes} id={open.id} title={open.title} place={!full && corner === 'br' ? 'beside' : 'dock'} bubble={!full} open={notes} onOpen={setNotes} />}
    </>
  );
}

/** In the root layout, above every page. It reads the URL, so it waits in its own Suspense. */
export function ClassDock() {
  return (
    <Suspense fallback={null}>
      <Dock />
    </Suspense>
  );
}

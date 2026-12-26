'use client';

import { useEffect, useRef, useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';

/** A random id for this open player (randomUUID is missing on plain http). */
const newId = () => {
  const h = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/**
 * Video/audio player that:
 * - resumes where the student stopped,
 * - counts only the pieces really played (seeking does not count, the same piece counts once),
 * - plays in one place at a time: it stops when the student starts a video on another device or tab,
 * - reports to the server every 15 seconds and when the page is left,
 * - shows the student's email moving over the video, so a screen recording can be traced.
 */
export function Player({
  id,
  kind,
  src,
  watermark,
  resumeAt,
  track,
}: {
  id: number;
  kind: string;
  src: string;
  watermark: string;
  resumeAt: number;
  track: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const pending = useRef<[number, number][]>([]); // pieces played, not yet reported
  const [elsewhere, setElsewhere] = useState(false);
  const last = useRef<number | null>(null);
  const [spot, setSpot] = useState({ top: 10, left: 10 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const play = newId();
    let claimed = false; // the server knows this player is the one playing

    const onLoaded = () => {
      if (resumeAt > 5 && el.duration && resumeAt < el.duration - 5) el.currentTime = resumeAt;
      last.current = el.currentTime;
    };
    const onTime = () => {
      const now = el.currentTime;
      if (last.current !== null && !el.paused && !el.seeking) {
        const step = now - last.current;
        if (step > 0 && step < 3) {
          // normal playback only
          const piece = pending.current.at(-1);
          if (piece && Math.abs(piece[1] - last.current) < 0.01) piece[1] = now;
          else pending.current.push([last.current, now]);
        }
      }
      last.current = now;
    };
    const onSeek = () => {
      last.current = el.currentTime;
    };

    const send = (beacon = false) => {
      if (!track) return;
      const parts = pending.current;
      const claim = !claimed && !el.paused;
      if (!claim && parts.reduce((n, [a, b]) => n + b - a, 0) < 1) return;
      pending.current = [];
      const body = JSON.stringify({ id, play, claim, position: Math.floor(el.currentTime), duration: Math.floor(el.duration || 0), parts });
      if (beacon && navigator.sendBeacon) {
        navigator.sendBeacon('/api/progress', new Blob([body], { type: 'application/json' }));
        return;
      }
      const keep = () => {
        pending.current = [...parts, ...pending.current].slice(-50); // sent again with the next report
      };
      fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
        .then(async (res) => {
          if (!res.ok) return keep();
          if (claim) claimed = true;
          const said = (await res.json().catch(() => null)) as { stop?: boolean } | null;
          if (!said?.stop) return;
          keep();
          if (el.paused) return;
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          else (el as HTMLVideoElement & { webkitExitFullscreen?: () => void }).webkitExitFullscreen?.(); // iPhone
          el.pause();
          setElsewhere(true);
        })
        .catch(keep);
    };

    const timer = setInterval(() => send(), 15000);
    const onPause = () => send();
    const onPlay = () => {
      claimed = false;
      setElsewhere(false);
      send();
    };
    const onHide = () => send(true);
    el.addEventListener('loadedmetadata', onLoaded);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('seeked', onSeek);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onPause);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(timer);
      send(true);
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('seeked', onSeek);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onPause);
      window.removeEventListener('pagehide', onHide);
    };
  }, [id, resumeAt, track]);

  // Move the watermark to a new random spot every 8 seconds.
  useEffect(() => {
    const t = setInterval(() => setSpot({ top: 5 + Math.random() * 80, left: 5 + Math.random() * 60 }), 8000);
    return () => clearInterval(t);
  }, []);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-black ${kind === 'audio' ? 'p-6' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      <video
        ref={ref}
        src={src}
        controls
        playsInline
        preload="metadata"
        controlsList="nodownload"
        disablePictureInPicture
        className={kind === 'audio' ? 'h-14 w-full' : 'aspect-video w-full'}
      />
      {kind === 'video' && (
        <span
          aria-hidden
          className="pointer-events-none absolute select-none text-xs font-semibold text-white/35 transition-all duration-1000"
          style={{ top: `${spot.top}%`, left: `${spot.left}%` }}
        >
          {watermark}
        </span>
      )}
      {elsewhere && (
        <div role="alert" className="absolute inset-0 flex flex-wrap content-center items-center justify-center gap-x-4 gap-y-3 bg-black/85 p-4 text-center text-white">
          <p className="flex items-center gap-2 text-sm font-semibold"><MonitorSmartphone size={18} className="shrink-0" /> Playing on another device or tab</p>
          <button type="button" className="btn-primary min-h-11" onClick={() => ref.current?.play().catch(() => {})}>Play here</button>
        </div>
      )}
    </div>
  );
}

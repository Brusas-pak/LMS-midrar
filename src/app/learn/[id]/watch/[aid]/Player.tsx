'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Video/audio player that:
 * - resumes where the student stopped,
 * - counts only seconds really played (seeking forward does not count),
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
  const pending = useRef(0); // seconds played, not yet reported
  const last = useRef<number | null>(null);
  const [spot, setSpot] = useState({ top: 10, left: 10 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onLoaded = () => {
      if (resumeAt > 5 && el.duration && resumeAt < el.duration - 5) el.currentTime = resumeAt;
      last.current = el.currentTime;
    };
    const onTime = () => {
      const now = el.currentTime;
      if (last.current !== null && !el.paused && !el.seeking) {
        const step = now - last.current;
        if (step > 0 && step < 3) pending.current += step; // normal playback only
      }
      last.current = now;
    };
    const onSeek = () => {
      last.current = el.currentTime;
    };

    const send = (beacon = false) => {
      if (!track) return;
      const watched = Math.floor(pending.current);
      if (watched < 1 && !beacon) return;
      pending.current -= watched;
      const body = JSON.stringify({
        id,
        position: Math.floor(el.currentTime),
        watched,
        duration: Math.floor(el.duration || 0),
      });
      if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/progress', new Blob([body], { type: 'application/json' }));
      else fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    };

    const timer = setInterval(() => send(), 15000);
    const onPause = () => send();
    const onHide = () => send(true);
    el.addEventListener('loadedmetadata', onLoaded);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('seeked', onSeek);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onPause);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(timer);
      send(true);
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('seeked', onSeek);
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
    </div>
  );
}

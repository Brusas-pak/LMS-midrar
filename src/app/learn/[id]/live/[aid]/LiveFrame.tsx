'use client';

import { useState } from 'react';
import { ExternalLink, Video } from 'lucide-react';
import { leaveInBrowser, openClass, useClassDock } from '@/lib/classDock';
import { Stage, type StageInfo } from './Stage';

/**
 * Staff only (students: StudentLive.tsx). The teacher starts the class here in the portal, where it stays open on
 * every page, or in the Zoom Workplace app. Whoever starts first is the host.
 */
export function LiveFrame({ activityId, backHref, info }: { activityId: number; backHref: string; info: StageInfo }) {
  const { open, left } = useClassDock();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const here = () => {
    setMsg('');
    if (!openClass({ id: activityId, title: info.title, href: `${backHref}/live/${activityId}`, back: backHref, staff: true })) setMsg(`You are in another class now: ${open?.title}. Leave it first.`);
  };
  const openApp = async () => {
    setMsg('');
    setBusy(true);
    try {
      const r = await fetch(`/api/live/${activityId}/app`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device: '', takeover: false }) });
      const d = await r.json();
      if (!d.ok) setMsg(d.error || 'Could not open the class.');
      else if (d.url.startsWith('zoommtg://') || d.url.startsWith('/api/live/') || /^https:\/\/([a-z0-9-]+\.)*zoom\.us\//.test(d.url)) {
        // Open here in the portal too (this tab or another one of this browser): that one leaves first, or the
        // meeting shows the same person twice.
        await leaveInBrowser(activityId);
        setMsg('Opening Zoom Workplace. If your browser asks, choose “Open Zoom Meetings”.');
        window.location.href = d.url;
      }
    } catch {
      setMsg('Connection problem. Try again.');
    }
    setBusy(false);
  };

  return (
    <Stage info={info}>
      <div className="flex flex-wrap justify-center gap-2.5">
        <button type="button" onClick={here} className="btn-primary px-7 py-3 text-base">
          <Video size={18} /> {left === activityId ? 'Join again' : info.state === 'live' ? 'Join here' : 'Start the class here'}
        </button>
        <button type="button" onClick={openApp} disabled={busy} className="stage-ghost">
          <ExternalLink size={17} /> Open in Zoom Workplace
        </button>
      </div>
      <p className="max-w-md text-sm text-white/70" role="status">{msg || 'Here, the class stays open while you use other pages of the portal. Whoever starts first is the host.'}</p>
    </Stage>
  );
}

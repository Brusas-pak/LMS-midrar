'use client';

import { useState } from 'react';
import { ExternalLink, Video } from 'lucide-react';
import { leaveInBrowser, openClass, useClassDock } from '@/lib/classDock';
import { LiveWatch } from '@/components/LiveWatch';
import { useZoomScreensTest } from '@/lib/appNative';
import { Stage, type StageInfo } from './Stage';

/**
 * Staff only (students: StudentLive.tsx). The teacher starts the class here in the portal, where it stays open on
 * every page, or in the Zoom Workplace app. Whoever starts first is the host.
 */
export function LiveFrame({ activityId, backHref, info }: { activityId: number; backHref: string; info: StageInfo }) {
  const { open, left } = useClassDock();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const canTest = useZoomScreensTest();
  const here = (zoomScreens = false) => {
    setMsg('');
    if (!openClass({ id: activityId, title: info.title, href: `${backHref}/live/${activityId}`, back: backHref, staff: true, zoomScreens })) setMsg(`You are in another class now: ${open?.title}. Leave it first.`);
  };
  const openApp = async () => {
    setMsg('');
    setBusy(true);
    // Its own tab, made right on the click (later a browser would block it), so the portal page stays as it is.
    const tab = window.open('', '_blank');
    if (!tab) {
      setBusy(false);
      return setMsg('Your browser blocked the new tab. Allow pop-ups for this site, then press the button again.');
    }
    tab.document.title = 'Opening Zoom…';
    tab.document.body.textContent = 'Opening Zoom Workplace…';
    let sent = false;
    try {
      // Open here in the portal too (this tab or another one of this browser): that one leaves first, or the
      // meeting shows the same person twice.
      await leaveInBrowser(activityId);
      const r = await fetch(`/api/live/${activityId}/app`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device: '', takeover: false }) });
      const d = await r.json();
      if (!d.ok) setMsg(d.error || 'Could not open the class.');
      else if (d.url.startsWith('zoommtg://') || d.url.startsWith('/api/live/') || /^https:\/\/([a-z0-9-]+\.)*zoom\.us\//.test(d.url)) {
        setMsg('Zoom Workplace opens in a new tab. If your browser asks there, choose “Open Zoom Meetings”.');
        tab.opener = null; // Zoom's page gets no hold on this one
        tab.location.replace(d.url);
        sent = true;
      }
    } catch {
      setMsg('Connection problem. Try again.');
    }
    if (!sent) tab.close();
    setBusy(false);
  };

  return (
    <Stage info={info}>
      <LiveWatch id={activityId} status={info.state} />
      <div className="flex flex-wrap justify-center gap-2.5">
        <button type="button" onClick={() => here()} className="btn-primary px-7 py-3 text-base">
          <Video size={18} /> {left === activityId ? 'Join again' : info.state === 'live' ? 'Join here' : 'Start the class here'}
        </button>
        <button type="button" onClick={openApp} disabled={busy} className="stage-ghost">
          <ExternalLink size={17} /> Open in Zoom Workplace
        </button>
      </div>
      {canTest && <button type="button" onClick={() => here(true)} className="stage-ghost">Test Zoom&apos;s own screens</button>}
      <p className="max-w-md text-sm text-white/70" role="status">{msg || 'Here, the class stays open while you use other pages of the portal. Whoever starts first is the host.'}</p>
    </Stage>
  );
}

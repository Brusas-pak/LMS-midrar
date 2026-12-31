'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Minimize2, Smartphone, Video } from 'lucide-react';
import { NotesBubble } from './NotesBubble';
import { holdStorage, zoomInApp, type ZoomEvent } from '@/lib/appNative';
import { classClosed, classHands, classOnWeb, classPhase, phaseNow, takeClassHere, useClassDock, type OpenClass } from '@/lib/classDock';

type Join = {
  ok: boolean; error?: string; status?: string; busy?: boolean; moved?: boolean; host?: boolean; track?: boolean;
  signature?: string; meetingNumber?: string; passWord?: string; userName?: string; userEmail?: string; zak?: string; customerKey?: string;
};

/** This phone's own random id, shared with the web class page: a student is in a class on one device only. */
function deviceId() {
  try {
    const old = localStorage.getItem('lms.device') || '';
    if (/^[A-Za-z0-9-]{8,64}$/.test(old)) return old;
    const id = crypto.randomUUID();
    localStorage.setItem('lms.device', id);
    return id;
  } catch {
    return `nostore-${Math.random().toString(36).slice(2, 12)}`;
  }
}

/**
 * A live class in our Android app: Zoom's own screens cover the app (ZoomClass.java). This is what stays behind
 * them: it asks the server for the class, counts the attendance on the app's ticks, and brings the person back in.
 */
export function NativeClass({ open }: { open: OpenClass }) {
  const { phase, takeover, turn } = useClassDock();
  const path = usePathname();
  const router = useRouter();
  const [note, setNote] = useState('Opening the class…');
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [notes, setNotes] = useState(false);
  const full = path === open.href;
  const { id, title } = open;
  const opened = useRef(open);

  useEffect(() => {
    const zoom = zoomInApp();
    if (!zoom) return;
    const device = deviceId();
    let over = false, inside = false, att: number | null = null, busy = false, ticks = 0, me: Join | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const asked = new Set<string>();
    const putBack = holdStorage();
    const post = (body: object) =>
      fetch(`/api/live/${id}/attend`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device, att, ...body }), keepalive: true }).then((r) => r.json());
    const stop = (text: string) => {
      if (over) return;
      setNote(text);
      setFailed(true);
    };

    // Students: count the time, and hear when another device takes the class over.
    const beat = async () => {
      if (busy || over) return;
      busy = true;
      try {
        const r = await post({ op: att ? 'ping' : 'join' });
        if (r?.kicked) {
          att = null;
          inside = false;
          classPhase('kicked');
          zoom.leave();
        } else if (!att && r?.ok && r.att) att = r.att;
        else if (att && r?.gone) att = null;
      } catch {}
      busy = false;
    };
    const left = () => {
      if (me?.track && att) post({ op: 'leave' }).catch(() => {});
      if (me && !me.track) post({ op: 'hostleave' }).catch(() => {});
      att = null;
    };

    const off = zoom.listen((e: ZoomEvent) => {
      if (over) return;
      putBack();
      if (e.type === 'small') {
        // "Notes & files" on Zoom's screen: the class is a small window now, the course page comes in front.
        if (location.pathname === opened.current.href) router.push(opened.current.back);
      } else if (e.type === 'joined') {
        inside = true;
        setNote('You are in the class');
        setFailed(false);
        classPhase('in');
        if (me?.track) beat();
        else post({ op: 'host' }).catch(() => {});
      } else if (e.type === 'tick') {
        if (me?.track) return void beat();
        // The host tells the server the class is on, and makes staff who join later co-host.
        if (e.host && ++ticks % 2 === 1) post({ op: 'host' }).catch(() => {});
        for (const p of e.staff ?? []) {
          if (p.key === me?.customerKey || asked.has(p.key)) continue;
          asked.add(p.key);
          post({ op: 'staffkey', key: p.key }).then((r) => r?.ok && zoom.coHost(p.id, p.key)).catch(() => asked.delete(p.key));
        }
      } else if (e.type === 'failed') {
        if (inside) left();
        inside = false;
        stop(e.error || 'Zoom could not open the class.');
      } else if (e.type === 'left') {
        // After "opened on another device" the question stays on the screen.
        if (phaseNow() === 'kicked') return;
        left();
        inside = false;
        classClosed();
      }
    });

    const start = async () => {
      try {
        const r = await fetch(`/api/live/${id}/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device, takeover }) });
        const c = (await r.json()) as Join;
        if (over) return;
        if (!c.ok) {
          if (c.status === 'waiting') {
            setNote('Waiting for the teacher to start the class. You join by yourself.');
            timer = setTimeout(start, 8000);
          } else if (c.busy) classPhase('busy');
          else stop(c.error || 'You cannot join this class.');
          return;
        }
        me = c;
        const enter = () => !over && zoom.open({ ...c, host: !c.track }).catch((e) => (e?.code === 'WEB' ? classOnWeb() : stop('Zoom could not start on this phone.')));
        if (c.moved) {
          // The other device leaves within about 10 seconds; the teacher never sees the same student twice.
          setNote('Closing the class on your other device…');
          timer = setTimeout(enter, 13_000);
        } else enter();
      } catch {
        stop('Connection problem. Check your internet.');
      }
    };
    start();

    return () => {
      over = true;
      clearTimeout(timer);
      off();
      if (inside) left();
      zoom.leave();
    };
  }, [id, takeover, turn, round, router]);

  // Signed out: the class goes too.
  const out = /^\/(login|signup)/.test(path);
  useEffect(() => {
    if (out) classClosed();
  }, [out]);

  const zoom = zoomInApp();
  const back = () => zoom?.back();
  const leave = () => {
    zoom?.leave();
    // Zoom answers "left" by itself; when it never opened, close here.
    if (phase !== 'in') classClosed();
  };
  useEffect(() =>
    classHands({
      leave: () => {
        zoomInApp()?.leave();
        if (phaseNow() !== 'in') classClosed();
      },
      back: () => zoomInApp()?.back(),
    }), []);
  const stuck = phase === 'busy' || phase === 'kicked';

  // Zoom's screens cover the app, so whenever this page is seen the class is small: the notes are one tap away.
  const pad = open.me && !open.staff && !stuck && (phase === 'in' || notes)
    ? <NotesBubble me={open.me} id={id} title={title} place={full ? 'page' : 'strip'} open={notes} onOpen={setNotes} /> : null;

  if (!full)
    return (
      <>
      <div className="class-native" role="region" aria-label={`Live class: ${title}`}>
        <span className="live-dot shrink-0" />
        <button type="button" className="min-w-0 flex-1 truncate text-left" dir="auto" onClick={() => (phase === 'in' ? back() : router.push(open.href))}>{phase === 'in' ? 'You are in the class' : 'Opening the class…'}<small dir="auto">{title}</small></button>
        <button type="button" className="leave" onClick={leave}><LogOut size={16} /> Leave</button>
      </div>
      {pad}
      </>
    );
  return (
    <>
    <div className="class-dock" data-mode="full" role="region" aria-label={`Live class: ${title}`}>
      <div className="class-bar">
        <span className="min-w-0 flex-1 truncate" dir="auto">{title}</span>
        <button type="button" aria-label="Look at other pages" onClick={() => router.push(open.back)}><Minimize2 size={16} /></button>
      </div>
      <div className="class-view">
        <div className="class-ask" role="status">
          {stuck ? (
            <>
              <Smartphone size={28} className="text-brand" />
              <b>{phase === 'kicked' ? 'Opened on another device' : 'Already open on another device'}</b>
              <p>You can be in a class on one device only. Move it here to go on; the other device is closed.</p>
              <span>
                <button type="button" onClick={classClosed}>Close</button>
                <button type="button" className="go" onClick={takeClassHere}>Use this device</button>
              </span>
            </>
          ) : (
            <>
              {phase === 'in' || failed ? <Video size={30} className="text-brand" /> : <span className="h-12 w-12 animate-spin rounded-full border-[3px] border-brand/25 border-t-brand" />}
              <b>{note}</b>
              {phase === 'in' && <p>The class goes on. You can look at other pages and come back.</p>}
              <span>
                <button type="button" onClick={failed ? classClosed : leave}>{failed ? 'Close' : 'Leave'}</button>
                {phase === 'in' && <button type="button" className="go" onClick={back}>Back to the class</button>}
                {failed && (
                  <button
                    type="button"
                    className="go"
                    onClick={() => {
                      setFailed(false);
                      setNote('Opening the class…');
                      classPhase('opening');
                      setRound((n) => n + 1);
                    }}
                  >
                    Try again
                  </button>
                )}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
    {pad}
    </>
  );
}

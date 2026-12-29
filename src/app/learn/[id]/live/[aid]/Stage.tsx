'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { zoomInApp } from '@/lib/appNative';
import { Check, LoaderCircle, Mic, Volume2, Wifi } from 'lucide-react';

export type StageInfo = { title: string; course: string; batch: string; teachers: string; when: string; startAt: string; state: 'live' | 'waiting' | 'upcoming' | 'ended' };

/** Days, hours, minutes and seconds to the class, large. At zero the page asks the server again. */
function Countdown({ at }: { at: string }) {
  const router = useRouter();
  const target = Date.parse(at);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let done = Date.now() >= target;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (!done && t >= target) {
        done = true;
        router.refresh();
      }
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [target, router]);
  const s = now === null ? null : Math.max(0, Math.floor((target - now) / 1000));
  if (s === 0) return <p className="text-lg font-semibold">Any moment now</p>;
  const parts: [number, string][] = s === null ? [] : [[Math.floor(s / 86400), 'days'], [Math.floor(s / 3600) % 24, 'hours'], [Math.floor(s / 60) % 60, 'min'], [s % 60, 'sec']];
  const show = parts.filter(([n, t]) => t !== 'days' || n > 0);
  return (
    <div className="flex min-h-[4.75rem] justify-center gap-2.5" role="timer" aria-label="Time until the class starts">
      {show.map(([n, t]) => (
        <span key={t} className="stage-digit"><b>{String(n).padStart(2, '0')}</b><small>{t}</small></span>
      ))}
    </div>
  );
}

function Row({ icon, name, state, text, action }: { icon: ReactNode; name: string; state: 'ok' | 'bad' | 'wait'; text: string; action?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${state === 'ok' ? 'bg-emerald-500/15 text-emerald-300' : state === 'bad' ? 'bg-red-500/20 text-red-300' : 'bg-white/10 text-white/70'}`}>
        {state === 'ok' ? <Check size={17} /> : icon}
      </span>
      <span className="min-w-0 flex-1 text-left"><span className="block text-sm font-semibold">{name}</span><span className="block text-xs text-white/65">{text}</span></span>
      {action}
    </li>
  );
}

/** Before class: is the internet good, can you hear, may the page use the microphone. Nothing here is recorded or sent. */
function Checks() {
  const [ms, setMs] = useState<number | null>(null);
  const [heard, setHeard] = useState(false);
  const [mic, setMic] = useState<'' | 'asking' | 'ok' | 'no'>('');
  useEffect(() => {
    let stop = false;
    (async () => {
      const times: number[] = [];
      try {
        for (let i = 0; i < 3; i++) {
          const t = performance.now();
          await fetch('/api/version', { cache: 'no-store' });
          times.push(performance.now() - t);
        }
        if (!stop) setMs(Math.round(Math.min(...times)));
      } catch {
        if (!stop) setMs(-1);
      }
    })();
    navigator.permissions?.query({ name: 'microphone' as PermissionName }).then((p) => !stop && p.state !== 'prompt' && setMic(p.state === 'granted' ? 'ok' : 'no')).catch(() => {});
    return () => {
      stop = true;
    };
  }, []);
  const chime = () => {
    try {
      const a = new AudioContext();
      [523.25, 659.25, 783.99].forEach((hz, i) => {
        const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.18;
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        o.connect(g).connect(a.destination);
        o.start(t);
        o.stop(t + 0.65);
      });
      setTimeout(() => a.close(), 1500);
      setHeard(true);
    } catch {}
  };
  const askMic = async () => {
    setMic('asking');
    try {
      (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
      setMic('ok');
    } catch {
      setMic('no');
    }
  };
  const bad = ms !== null && (ms < 0 || ms > 900);
  return (
    <ul className="divide-y divide-white/10">
      <Row icon={ms === null ? <LoaderCircle size={17} className="animate-spin" /> : <Wifi size={17} />} name="Internet" state={ms === null ? 'wait' : bad ? 'bad' : 'ok'} text={ms === null ? 'Checking…' : ms < 0 ? 'No connection. Check your Wi-Fi or mobile data.' : bad ? 'Slow. Move closer to the Wi-Fi if you can.' : ms > 400 ? 'Good' : 'Very good'} />
      <Row icon={<Volume2 size={17} />} name="Sound" state={heard ? 'ok' : 'wait'} text={heard ? 'Heard nothing? Turn the volume up.' : 'Check that you can hear.'} action={<button type="button" onClick={chime} className="stage-mini">{heard ? 'Again' : 'Play'}</button>} />
      <Row
        icon={mic === 'asking' ? <LoaderCircle size={17} className="animate-spin" /> : <Mic size={17} />}
        name="Microphone"
        state={mic === 'ok' ? 'ok' : mic === 'no' ? 'bad' : 'wait'}
        text={mic === 'ok' ? 'Ready' : mic === 'no' ? 'Blocked. Allow it in your browser or phone settings.' : 'Needed when the teacher asks you to speak.'}
        action={mic === '' && <button type="button" onClick={askMic} className="stage-mini">Allow</button>}
      />
    </ul>
  );
}

// Zoom's own files for the class (about 4 MB), the same version as public/zoom/meeting.html. Fetched while people wait, so the class opens at once.
const ZOOM = 'https://source.zoom.us/';
const ZOOM_FILES = [...['react', 'react-dom', 'redux', 'redux-thunk', 'react-redux', 'lodash'].map((f) => `${ZOOM}6.10.5/lib/vendor/${f}.min.js`), `${ZOOM}zoom-meeting-6.10.5.min.js`];

/** The dark opening screen of a live class; the buttons under the countdown come from the page. */
export function Stage({ info, children, checks = true }: { info: StageInfo; children: ReactNode; checks?: boolean }) {
  const live = info.state === 'live';
  const soon = info.state !== 'ended';
  useEffect(() => {
    if (!soon || zoomInApp()) return;
    for (const href of ZOOM_FILES) {
      if (document.head.querySelector(`link[href="${href}"]`)) continue;
      const l = document.createElement('link');
      l.rel = 'prefetch';
      l.as = 'script';
      l.href = href;
      document.head.append(l);
    }
  }, [soon]);
  const words = { live: 'Live now', waiting: 'Starting soon', upcoming: 'Upcoming', ended: 'Class over' }[info.state];
  return (
    <section className="stage" data-state={info.state}>
      <span aria-hidden className="stage-glow" />
      <div className={`relative grid items-center gap-8 ${checks ? 'lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]' : ''}`}>
        <div className="flex min-w-0 flex-col items-center text-center">
          <span className="stage-rings" aria-hidden>
            <i /><i /><i />
            <b>{(info.teachers || info.course).trim().charAt(0).toUpperCase()}</b>
          </span>
          <span className={`mt-5 flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${live ? 'bg-red-600' : 'bg-white/10'}`}>
            {live && <span className="h-2 w-2 rounded-full bg-white" />}{words}
          </span>
          <h1 className="mt-3 max-w-full text-2xl font-bold tracking-tight sm:text-3xl" dir="auto">{info.title}</h1>
          <p className="mt-1.5 text-sm text-white/70">{info.course} · {info.batch}</p>
          <p className="text-sm text-white/70">{info.when}{info.teachers && ` · with ${info.teachers}`}</p>
          {(info.state === 'waiting' || info.state === 'upcoming') && <div className="mt-6"><Countdown at={info.startAt} /></div>}
          <div className="mt-6 flex flex-col items-center gap-3">{children}</div>
        </div>
        {checks && (
          <div className="stage-panel">
            <h2 className="mb-1 text-left text-sm font-bold">Before you join</h2>
            <Checks />
          </div>
        )}
      </div>
    </section>
  );
}

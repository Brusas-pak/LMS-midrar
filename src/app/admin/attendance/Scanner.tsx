'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, CheckCircle2, CircleAlert, Keyboard, RotateCcw } from 'lucide-react';
import { scanCard, todaysAttendance, type DayRow, type ScanResult } from '@/app/actions/qrAttendance';

type Batch = { id: number; label: string };

/** Camera scanner: reads the card QR in the browser (nothing leaves the phone but the code itself). */
export function Scanner({ batches }: { batches: Batch[] }) {
  const [batch, setBatch] = useState<number>(batches[0]?.id ?? 0);
  const [on, setOn] = useState(false);
  const [camErr, setCamErr] = useState('');
  const [last, setLast] = useState<ScanResult | null>(null);
  const [rows, setRows] = useState<DayRow[]>([]);
  const [enrolled, setEnrolled] = useState(0);
  const [manual, setManual] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recent = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const busy = useRef(false);

  const load = useCallback(async (id: number) => {
    if (!id) return;
    const r = await todaysAttendance(id);
    if (r.ok) {
      setRows(r.rows);
      setEnrolled(r.enrolled);
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => load(batch), 0); // after paint; also when the batch changes
    return () => clearTimeout(t);
  }, [batch, load]);

  const submit = useCallback(
    async (code: string) => {
      if (busy.current || !batch) return;
      const now = Date.now();
      if (recent.current.code === code && now - recent.current.at < 4000) return; // the same card held in front of the camera
      recent.current = { code, at: now };
      busy.current = true;
      const r = await scanCard(batch, code);
      busy.current = false;
      setLast(r);
      navigator.vibrate?.(r.ok && r.state === 'marked' ? 80 : [60, 60, 60]);
      if (r.ok) load(batch);
    },
    [batch, load]
  );

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setOn(false);
  }, []);
  useEffect(() => stop, [stop]);

  const start = async () => {
    setCamErr('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play();
      }
      setOn(true);
    } catch {
      setCamErr('The camera did not open. Allow camera access for this site, or type the code below.');
    }
  };

  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      const v = video.current;
      const c = canvas.current;
      if (!v || !c || v.readyState < 2) return;
      const w = 480;
      const h = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, w, h);
      const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      if (found?.data) submit(found.data);
    }, 250);
    return () => clearInterval(t);
  }, [on, submit]);

  if (!batches.length) return <p className="card p-6 text-sm text-muted">You have no batches to take attendance for.</p>;

  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <div className="card p-4">
        <label className="label" htmlFor="qr-batch">Batch</label>
        <select id="qr-batch" className="input" value={batch} onChange={(e) => { setBatch(Number(e.target.value)); setLast(null); }}>
          {batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>

        <div className="relative mt-4 aspect-[4/3] overflow-hidden rounded-2xl bg-night">
          <video ref={video} playsInline muted className={`h-full w-full object-cover ${on ? '' : 'hidden'}`} />
          <canvas ref={canvas} className="hidden" />
          {on ? (
            <span className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-brand/80 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />
          ) : (
            <button type="button" onClick={start} className="absolute inset-0 grid place-items-center text-white">
              <span className="flex flex-col items-center gap-2"><Camera size={34} /> <span className="font-semibold">Start camera</span></span>
            </button>
          )}
        </div>
        {on && (
          <button type="button" className="btn-ghost mt-3" onClick={stop}><CameraOff size={16} /> Stop camera</button>
        )}
        {camErr && <p className="mt-3 text-sm text-red-600">{camErr}</p>}

        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            recent.current = { code: '', at: 0 };
            submit(manual.trim());
            setManual('');
          }}
        >
          <span className="relative flex-1">
            <Keyboard size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input pl-9" placeholder="Or type the card code (AM-…)" value={manual} maxLength={20} onChange={(e) => setManual(e.target.value)} />
          </span>
          <button className="btn-primary" disabled={!manual.trim()}>Mark</button>
        </form>

        <div aria-live="polite">
          {last && (
            <div className={`rise mt-4 flex items-center gap-3 rounded-2xl p-4 ${!last.ok ? 'bg-red-50 text-red-800' : last.state === 'marked' ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
              {last.ok ? <CheckCircle2 size={26} /> : <CircleAlert size={26} />}
              <div>
                <p className="font-bold">{last.ok ? last.name : 'Not marked'}</p>
                <p className="text-sm">{last.ok ? (last.state === 'marked' ? `Present · ${last.at}` : `Already marked today at ${last.at}`) : last.error}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="card h-fit p-4">
        <div className="flex items-center justify-between">
          <p className="font-bold tracking-tight">Today · {rows.length} of {enrolled} present</p>
          <button type="button" className="rounded-lg p-1.5 text-muted hover:bg-paper" onClick={() => load(batch)} title="Refresh"><RotateCcw size={15} /></button>
        </div>
        <ul className="mt-3 divide-y divide-line text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex justify-between py-2"><span className="font-medium">{r.name}</span><span className="text-muted">{r.at}</span></li>
          ))}
          {rows.length === 0 && <li className="py-6 text-center text-muted">No one scanned yet today.</li>}
        </ul>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ImageUp, Save } from 'lucide-react';
import { saveLetterDesign } from '@/app/actions/lorLetters';
import { drawLetter, uploadDesign, type Drawn } from '@/lib/letterDraw';
import { LETTER_LABEL, defaultFields, fieldsOf, letterValues, type FieldBox, type LetterDesign, type LetterField, type LetterKind, type LetterValues, type Signer } from '@/lib/letters';

const SAMPLE = { nameOn: 'Muhammad Abdullah Khan', courseOn: 'Diploma Islamic Studies', issueDate: '26 December 2026', attendance: '92%', marks: '431 / 500', grade: 'A+', signerId: null };

/** Draws the letter whenever something changes; an older, slower drawing never lands on a newer one. */
export function LetterPreview({ design, values, onDrawn, onError }: { design: LetterDesign; values: LetterValues; onDrawn?: (d: Drawn) => void; onError?: (text: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cb = useRef({ onDrawn, onError });
  useEffect(() => {
    cb.current = { onDrawn, onError };
  });
  useEffect(() => {
    let old = false;
    const c = canvas.current;
    if (!c) return;
    drawLetter(c, design, values, 1400, () => old)
      .then((d) => !old && cb.current.onDrawn?.(d))
      .catch((e: Error) => !old && cb.current.onError?.(e.message));
    return () => {
      old = true;
    };
  }, [design, values]);
  return (
    <canvas ref={canvas} role="img" aria-label="Preview of the letter" className="block w-full bg-white" style={{ aspectRatio: `${design.width} / ${design.height}` }} />
  );
}

export function LetterDesigner({ kind, saved, signer }: { kind: LetterKind; saved: LetterDesign | null; signer: Signer | undefined }) {
  const router = useRouter();
  const [design, setDesign] = useState(saved);
  const [picked, setPicked] = useState<LetterField>('studentName');
  const [name, setName] = useState(SAMPLE.nameOn);
  const [drawn, setDrawn] = useState<Drawn>({});
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ f: LetterField; dx: number; dy: number; r: DOMRect } | null>(null);
  const values = useMemo(() => {
    const v = letterValues({ ...SAMPLE, nameOn: name || 'Student name' }, kind, 'LOR-2026-ABCD1234', signer, true);
    return { ...v, signerName: v.signerName || 'Teacher name', signerTitle: v.signerTitle || 'Course teacher' };
  }, [name, kind, signer]);
  const names = fieldsOf(kind);

  const change = (patch: Partial<LetterDesign>) => {
    setDesign((d) => d && { ...d, ...patch });
    setDirty(true);
    setMsg(null);
  };
  const setBox = (f: LetterField, patch: Partial<FieldBox>) => {
    setDesign((d) => d && { ...d, fields: { ...d.fields, [f]: { ...d.fields[f], ...patch } } });
    setDirty(true);
    setMsg(null);
  };
  const place = (f: LetterField, x: number, y: number) => {
    const b = design!.fields[f];
    setBox(f, { x: Math.round(Math.min(100 - b.w, Math.max(0, x)) * 10) / 10, y: Math.round(Math.min(98, Math.max(0, y)) * 10) / 10 });
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const up = await uploadDesign(file);
      setDesign((d) => ({ font: d?.font ?? 'sans', color: d?.color ?? '#2c221e', fields: d?.fields ?? defaultFields(kind), ...up }));
      setDirty(true);
      setMsg({ ok: true, text: 'Picture uploaded. Place the text, then save.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  };
  const save = () =>
    start(async () => {
      if (!design) return;
      const r = await saveLetterDesign(kind, design);
      if (!r.ok) return setMsg({ ok: false, text: r.error || 'Could not save.' });
      setDirty(false);
      setMsg({ ok: true, text: 'Saved. New letters use this design; letters already made stay as they are.' });
      router.refresh();
    });

  const uploadButton = (
    <label className={`btn-ghost min-h-11 cursor-pointer focus-within:ring-2 focus-within:ring-brand ${busy ? 'pointer-events-none opacity-60' : ''}`}>
      <ImageUp size={16} /> {busy ? 'Uploading…' : design ? 'Change picture' : 'Upload design'}
      <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy}
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = '';
        }} />
    </label>
  );
  const status = msg && <p role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>;

  if (!design)
    return (
      <div className="card grid place-items-center gap-3 p-8 text-center">
        <p className="font-semibold">No design yet</p>
        <p className="max-w-md text-sm text-muted">Upload the finished page as a picture (A4, about 2480 × 3508 pixels), with the places for the name, date and signature left empty.</p>
        {uploadButton}
        {status}
      </div>
    );

  const b = design.fields[picked];
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        <div ref={stage} className="relative mx-auto max-w-3xl select-none overflow-hidden rounded-xl border border-line shadow-sm">
          <LetterPreview design={design} values={values} onDrawn={setDrawn} onError={(text) => setMsg({ ok: false, text })} />
          {names.filter((f) => design.fields[f].on).map((f) => {
            const x = design.fields[f];
            return (
              <button key={f} type="button" aria-label={`${LETTER_LABEL[f]}: drag, or use the arrow keys, to move`} aria-pressed={picked === f}
                className={`absolute min-h-5 cursor-move touch-none rounded border border-dashed ${picked === f ? 'border-2 border-[#d9691e] bg-[#ff8d28]/10' : 'border-black/30 hover:border-[#d9691e]'}`}
                style={{ left: `${x.x}%`, top: `${x.y}%`, width: `${x.w}%`, height: `${Math.max(drawn[f] ?? 0, f === 'signature' && !values.signature ? 6 : 1.8)}%` }}
                onFocus={() => setPicked(f)}
                onPointerDown={(e) => {
                  const r = stage.current!.getBoundingClientRect();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { f, r, dx: ((e.clientX - r.left) / r.width) * 100 - x.x, dy: ((e.clientY - r.top) / r.height) * 100 - x.y };
                  setPicked(f);
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (d?.f === f) place(f, ((e.clientX - d.r.left) / d.r.width) * 100 - d.dx, ((e.clientY - d.r.top) / d.r.height) * 100 - d.dy);
                }}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 2 : 0.3;
                  const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
                  if (!by) return;
                  e.preventDefault();
                  place(f, x.x + by[0], x.y + by[1]);
                }}
              >
                {f === 'signature' && !values.signature && <span className="text-xs text-gray-500">Signature</span>}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-center text-xs text-muted">Drag a box to its place on the page. The dashed lines are not printed.</p>
      </div>

      <aside className="card h-fit space-y-4 p-5 xl:sticky xl:top-20">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary min-h-11" disabled={pending || busy || !dirty} onClick={save}><Save size={16} /> {pending ? 'Saving…' : dirty ? 'Save design' : 'Saved'}</button>
          {uploadButton}
        </div>
        {status}
        <label className="block text-xs text-muted">
          Try a name (Urdu too)
          <input dir="auto" className="input mt-1" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="What is printed">
          {names.map((f) => (
            <button key={f} type="button" aria-pressed={picked === f} onClick={() => setPicked(f)}
              className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${picked === f ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line text-muted'}`}>
              {LETTER_LABEL[f]}{design.fields[f].on ? '' : ' · off'}
            </button>
          ))}
        </div>
        <fieldset className="space-y-3 rounded-xl bg-paper/60 p-3">
          <legend className="sr-only">{LETTER_LABEL[picked]}</legend>
          <label className="flex min-h-9 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={b.on} disabled={picked === 'studentName'} onChange={(e) => setBox(picked, { on: e.target.checked })} /> Print {LETTER_LABEL[picked].toLowerCase()}
          </label>
          <label className="block text-xs text-muted">
            Width
            <input type="range" className="w-full" min={4} max={100} step={0.5} value={b.w} onChange={(e) => { const w = Number(e.target.value); setBox(picked, { w, x: Math.min(b.x, 100 - w) }); }} />
          </label>
          {picked !== 'signature' && (
            <>
              <label className="block text-xs text-muted">
                Text size
                <input type="range" className="w-full" min={0.8} max={8} step={0.1} value={b.size} onChange={(e) => setBox(picked, { size: Number(e.target.value) })} />
              </label>
              <div className="flex items-end gap-3">
                <label className="flex-1 text-xs text-muted">
                  Align
                  <select className="input mt-1 py-1.5" value={b.align} onChange={(e) => setBox(picked, { align: e.target.value as FieldBox['align'] })}>
                    <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                  </select>
                </label>
                <label className="flex min-h-10 items-center gap-2 text-xs text-muted"><input type="checkbox" checked={b.bold} onChange={(e) => setBox(picked, { bold: e.target.checked })} /> Bold</label>
              </div>
            </>
          )}
        </fieldset>
        <div className="flex items-end gap-3">
          <label className="flex-1 text-xs text-muted">
            Font
            <select className="input mt-1 py-1.5" value={design.font} onChange={(e) => change({ font: e.target.value === 'serif' ? 'serif' : 'sans' })}>
              <option value="sans">Sans</option><option value="serif">Serif (Amiri)</option>
            </select>
          </label>
          <label className="text-xs text-muted">
            Colour
            <input type="color" className="mt-1 block h-10 w-14 rounded border border-line" value={design.color} onChange={(e) => change({ color: e.target.value })} />
          </label>
        </div>
      </aside>
    </div>
  );
}

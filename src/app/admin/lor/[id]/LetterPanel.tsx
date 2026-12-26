'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileCheck2, FileDown, Printer, RotateCcw } from 'lucide-react';
import { allowLetterDownload, assignLorTo, changeLorCopy } from '@/app/actions/lorLetters';
import { printPage, saveFile } from '@/lib/appNative';
import { letterPicture } from '@/lib/letterDraw';
import { letterValues, type LetterDesign, type LetterDetails, type LetterKind, type Signer } from '@/lib/letters';
import { LetterPreview } from '../letters/LetterDesigner';
import { useRun } from './StaffActions';

type Saved = LetterDetails & { allowed: number; used: number; lastDownloadAt: string | null; madeAt: string; madeBy: string };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Karachi' });

/** Prints one picture on a full page, without the site around it. */
async function printPicture(blob: Blob, title: string, landscape: boolean) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  await img.decode();
  const sheet = document.createElement('div');
  sheet.className = 'print-area print-sheet';
  sheet.append(img);
  const page = document.createElement('style');
  page.textContent = `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 0; }`;
  document.head.append(page);
  document.body.append(sheet);
  document.documentElement.classList.add('printing-letter');
  try {
    await printPage(title);
  } finally {
    // The phone app reads the page a moment after it is asked to print.
    setTimeout(() => {
      document.documentElement.classList.remove('printing-letter');
      sheet.remove();
      page.remove();
      URL.revokeObjectURL(url);
    }, 1500);
  }
}

export function LetterPanel({ id, ref_, kind, design, signers, first, saved }: {
  id: number; ref_: string; kind: LetterKind; design: LetterDesign | null; signers: Signer[]; first: LetterDetails; saved: Saved | null;
}) {
  const router = useRouter();
  const { pending, run, note } = useRun();
  const [d, setD] = useState<LetterDetails>(saved ?? first);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const signer = kind === 'exam' ? signers.find((s) => s.ceo) : signers.find((s) => s.id === d.signerId && !s.ceo);
  const values = useMemo(() => letterValues(d, kind, ref_, signer, true), [d, kind, ref_, signer]);
  const set = (patch: Partial<LetterDetails>) => {
    setD((x) => ({ ...x, ...patch }));
    setMsg(null);
  };
  const task = async (name: string, fn: () => Promise<string | void>) => {
    setBusy(name);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ ok: true, text });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message || 'Something went wrong. Try again.' });
    }
    setBusy('');
  };

  if (!design)
    return (
      <section className="card space-y-2 p-5 text-sm">
        <h2 className="font-bold tracking-tight">Letter</h2>
        <p className="text-muted">The {kind === 'exam' ? 'exam' : 'faculty'} letter design is not uploaded yet, so this letter cannot be made.</p>
        <Link href={`/admin/lor/letters?tab=${kind}`} className="btn-primary min-h-11">Upload the design</Link>
      </section>
    );

  const missing = !signer ? 'Choose who signs this letter.' : !signer.signatureKey ? `The signature of ${signer.name} is not uploaded yet.` : d.nameOn.trim().length < 2 ? 'Write the student name.' : '';
  const make = () =>
    task('make', async () => {
      const form = new FormData();
      for (const k of ['nameOn', 'courseOn', 'issueDate', 'attendance', 'marks', 'grade'] as const) form.set(k, d[k]);
      form.set('signerId', String(d.signerId ?? ''));
      form.set('file', new File([await letterPicture(design, values)], 'letter.jpg', { type: 'image/jpeg' }));
      const r = await fetch(`/api/lor/${id}/letter`, { method: 'PUT', body: form }).catch(() => null);
      const j = (await r?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!j?.ok) throw new Error(j?.error || 'The letter was not saved. Check your connection and try again.');
      router.refresh();
      return 'The letter is ready; the student is told.';
    });
  const print = (signed: boolean) => task(signed ? 'print' : 'blank', async () => printPicture(await letterPicture(design, letterValues(d, kind, ref_, signer, signed)), ref_, design.width > design.height));
  const text = (k: 'nameOn' | 'courseOn' | 'issueDate' | 'attendance' | 'marks' | 'grade', label: string, max: number) => (
    <label className="text-xs text-muted">{label}<input dir="auto" className="input mt-1" maxLength={max} value={d[k]} onChange={(e) => set({ [k]: e.target.value })} /></label>
  );
  return (
    <section className="card space-y-4 p-5 text-sm">
      <div>
        <h2 className="font-bold tracking-tight">Letter · {kind === 'exam' ? 'exam' : 'faculty'}</h2>
        {saved ? (
          <p className="text-xs text-muted">
            Made {when(saved.madeAt)}{saved.madeBy ? ` by ${saved.madeBy}` : ''}. Downloaded {saved.used} of {saved.allowed}{saved.lastDownloadAt ? `, last on ${when(saved.lastDownloadAt)}` : ''}.
          </p>
        ) : (
          <p className="text-xs text-muted">Check every line, then make the letter ready. The student can download it once.</p>
        )}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {text('nameOn', 'Student name', 120)}
            {text('courseOn', 'Course name', 200)}
            {text('issueDate', 'Date', 60)}
            {kind === 'exam' && <>{text('attendance', 'Attendance', 40)}{text('marks', 'Marks', 40)}{text('grade', 'Grade', 40)}</>}
            <label className="text-xs text-muted">
              Signed by
              {kind === 'exam' ? (
                <input className="input mt-1" value={signer?.name ?? ''} readOnly />
              ) : (
                <select className="input mt-1" value={d.signerId ?? ''} onChange={(e) => set({ signerId: Number(e.target.value) || null })}>
                  <option value="">Choose the teacher</option>
                  {signers.filter((s) => !s.ceo && (s.active || s.id === d.signerId)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
            </label>
          </div>
          {missing && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">{missing} <Link className="font-semibold underline" href="/admin/lor/letters?tab=signers">Signers</Link></p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary min-h-11" disabled={!!busy || !!missing}
              onClick={() => confirm(saved ? 'Make this letter again? The new one replaces the old one and the student is told.' : 'Make this letter ready? The student is told and can download it once.') && make()}>
              <FileCheck2 size={16} /> {busy === 'make' ? 'Making…' : saved ? 'Make again' : 'Make letter ready'}
            </button>
            {saved && (
              <button type="button" className="btn-ghost min-h-11" disabled={!!busy}
                onClick={() => task('pdf', async () => {
                  const r = await fetch(`/api/lor/${id}/letter`, { cache: 'no-store' });
                  if (!r.ok) throw new Error('The PDF could not be opened. Try again.');
                  await saveFile(await r.blob(), `${ref_}.pdf`);
                })}>
                <FileDown size={16} /> PDF
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost min-h-11" disabled={!!busy || !!missing} onClick={() => print(true)}><Printer size={16} /> Print signed</button>
            <button type="button" className="btn-ghost min-h-11" disabled={!!busy} onClick={() => print(false)}><Printer size={16} /> Print for hand signature</button>
          </div>
          {saved && saved.used >= saved.allowed && (
            <button type="button" className="btn-ghost min-h-11" disabled={pending} onClick={() => run(() => allowLetterDownload(id), 'The student can download once more.')}><RotateCcw size={16} /> Allow one more download</button>
          )}
          {msg && <p role="status" className={msg.ok ? 'text-emerald-700' : 'text-red-600'}>{msg.text}</p>}
          {note}
        </div>
        <div className="mx-auto w-full max-w-md overflow-hidden rounded-xl border border-line">
          <LetterPreview design={design} values={values} onError={(t) => setMsg({ ok: false, text: t })} />
        </div>
      </div>
    </section>
  );
}

/** Who looks after this request, and which copy the student wants. */
export function RequestSettings({ id, handledBy, handler, staff, copy }: { id: number; handledBy: number | null; handler: string | null; staff: { id: number; name: string }[]; copy: string }) {
  const { pending, run, note } = useRun();
  return (
    <section className="card space-y-3 p-5">
      <label className="block text-xs text-muted">
        Coordinator
        <select className="input mt-1" value={handledBy ?? ''} disabled={pending} onChange={(e) => run(() => assignLorTo(id, Number(e.target.value) || null), 'Saved.')}>
          <option value="">Nobody yet</option>
          {handledBy !== null && !staff.some((s) => s.id === handledBy) && <option value={handledBy} disabled>{handler ?? 'Former admin'}</option>}
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="block text-xs text-muted">
        Copy
        <select className="input mt-1" value={copy} disabled={pending} onChange={(e) => run(() => changeLorCopy(id, e.target.value === 'hard' ? 'hard' : 'soft'), 'Saved.')}>
          <option value="soft">Soft copy</option><option value="hard">Printed copy</option>
        </select>
      </label>
      {note}
    </section>
  );
}

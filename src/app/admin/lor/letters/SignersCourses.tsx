'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Pencil, PenLine, Plus } from 'lucide-react';
import { saveLetterCourse, saveLetterSigner } from '@/app/actions/lorLetters';
import { uploadSignature } from '@/lib/letterDraw';
import { artUrl, type CourseLetter, type LetterKind, type Signer } from '@/lib/letters';

const NEW: Signer = { id: 0, name: '', title: 'Course teacher', ceo: false, signatureKey: null, active: true };

function SignerForm({ s, onDone }: { s: Signer; onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(s.name);
  const [title, setTitle] = useState(s.title);
  const [key, setKey] = useState(s.signatureKey);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      setKey(await uploadSignature(file));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <form className="space-y-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveLetterSigner({ id: s.id || null, name, title, signatureKey: key, active: s.active });
          if (!r.ok) return setError(r.error || 'Could not save.');
          router.refresh();
          onDone();
        });
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted">Name on the letter<input className="input mt-1" dir="auto" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="text-xs text-muted">Title under the name<input className="input mt-1" dir="auto" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-20 w-44 place-items-center overflow-hidden rounded-xl border border-line bg-white p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private picture, served to admins only */}
          {key ? <img src={artUrl(key)} alt={`Signature of ${name}`} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-gray-500">No signature yet</span>}
        </span>
        <label className={`btn-ghost min-h-11 cursor-pointer focus-within:ring-2 focus-within:ring-brand ${busy ? 'pointer-events-none opacity-60' : ''}`}>
          <PenLine size={16} /> {busy ? 'Uploading…' : key ? 'Change signature' : 'Upload signature'}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      <p className="text-xs text-muted">Sign on plain white paper and take a clear photo. The white is removed by itself.</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary min-h-11" disabled={pending || busy}>{pending ? 'Saving…' : 'Save signer'}</button>
        <button type="button" className="btn-ghost min-h-11" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

export function Signers({ signers }: { signers: Signer[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <div className="card divide-y divide-line overflow-hidden">
        {signers.map((s) =>
          open === s.id ? (
            <SignerForm key={s.id} s={s} onDone={() => setOpen(null)} />
          ) : (
            <div key={s.id} className={`flex flex-wrap items-center gap-3 p-4 ${s.active ? '' : 'opacity-60'}`}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold" dir="auto">{s.name}{s.ceo && <span className="ml-2 rounded-full bg-brand/10 px-2 py-0.5 text-xs text-brand-dark">CEO · exam letters</span>}</p>
                <p className="text-xs text-muted" dir="auto">{s.title || 'No title'} · {s.signatureKey ? 'signature saved' : <span className="font-semibold text-amber-700">signature missing</span>}{s.active ? '' : ' · hidden'}</p>
              </div>
              <button type="button" className="btn-ghost min-h-11" onClick={() => setOpen(s.id)}><Pencil size={15} /> Edit</button>
              {!s.ceo && (
                <button type="button" className="btn-ghost min-h-11" disabled={pending}
                  onClick={() => start(async () => {
                    const r = await saveLetterSigner({ ...s, active: !s.active });
                    setError(r.ok ? '' : r.error || 'Could not save.');
                    router.refresh();
                  })}>
                  {s.active ? <><EyeOff size={15} /> Hide</> : <><Eye size={15} /> Show</>}
                </button>
              )}
            </div>
          )
        )}
        {open === 0 && <SignerForm s={NEW} onDone={() => setOpen(null)} />}
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {open !== 0 && <button type="button" className="btn-ghost min-h-11" onClick={() => setOpen(0)}><Plus size={16} /> Add a teacher</button>}
    </div>
  );
}

export function CourseLetters({ courses, signers }: { courses: CourseLetter[]; signers: Signer[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(courses);
  const [note, setNote] = useState<{ id: number; ok: boolean; text: string } | null>(null);
  const [, start] = useTransition();
  const teachers = signers.filter((s) => !s.ceo && s.active);
  const ceo = signers.find((s) => s.ceo);
  const save = (c: CourseLetter, kind: LetterKind, signerId: number | null) => {
    const next = { ...c, kind, signerId: kind === 'exam' ? null : signerId };
    setRows((all) => all.map((r) => (r.courseId === c.courseId ? next : r)));
    setNote(null);
    start(async () => {
      const r = await saveLetterCourse(c.courseId, next.kind, next.signerId);
      if (!r.ok) setRows((all) => all.map((x) => (x.courseId === c.courseId ? c : x)));
      setNote({ id: c.courseId, ok: r.ok, text: r.ok ? 'Saved' : r.error || 'Not saved' });
      router.refresh();
    });
  };
  return (
    <ul className="card divide-y divide-line">
      {rows.map((c) => (
        <li key={c.courseId} className="flex flex-wrap items-center gap-2 p-3">
          <div className="min-w-48 flex-1">
            <p className="text-sm font-semibold">{c.course} <span className="text-xs font-normal text-muted">#{c.courseId}</span></p>
            <p className="text-xs text-muted">{c.group}{note?.id === c.courseId && <span role="status" className={`ml-2 font-semibold ${note.ok ? 'text-emerald-700' : 'text-red-600'}`}>{note.text}</span>}</p>
          </div>
          <select aria-label={`Letter for ${c.course}`} className="input w-auto py-2 text-sm" value={c.kind} onChange={(e) => save(c, e.target.value === 'exam' ? 'exam' : 'faculty', c.signerId)}>
            <option value="exam">Exam letter</option><option value="faculty">Faculty letter</option>
          </select>
          {c.kind === 'exam' ? (
            <span className="w-52 px-3 text-sm text-muted">{ceo?.name ?? 'CEO'}</span>
          ) : (
            <select aria-label={`Signer for ${c.course}`} className="input w-52 py-2 text-sm" value={c.signerId ?? ''} onChange={(e) => save(c, 'faculty', Number(e.target.value) || null)}>
              <option value="">Choose the teacher</option>
              {teachers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </li>
      ))}
    </ul>
  );
}

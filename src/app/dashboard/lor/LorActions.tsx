'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Download, Video } from 'lucide-react';
import { askNewVivaTimeAction, disputeLorRequest } from '@/app/actions/lor';
import { saveFile } from '@/lib/appNative';

/** Asks the server for the Zoom link at the moment of joining, then opens Zoom. Used by students and staff. */
export function VivaButton({ id, label = 'Join viva', open = true }: { id: number; label?: string; open?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await fetch(`/api/lor/${id}/viva`, { method: 'POST', cache: 'no-store' });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
      if (d.ok && d.url && /^https:\/\/([a-z0-9-]+\.)*zoom\.us\//.test(d.url)) window.location.href = d.url;
      else setError(d.error || 'Could not open the viva. Try again.');
    } catch {
      setError('No connection. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" className="btn-primary" disabled={busy || !open} onClick={go}>
        <Video size={15} /> {busy ? 'Opening Zoom…' : label}
      </button>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

/** Shown once the viva time has passed: the student says they missed it and asks for a new time (once). */
export function MissedVivaBox({ id }: { id: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-200/30">
      <p className="text-sm font-semibold text-amber-800">Missed your viva?</p>
      <p className="mt-0.5 text-xs text-amber-800">Tell us why in a line and ask for a new time. The office will set it and tell you here and by email.</p>
      <textarea
        className="input mt-2 text-sm"
        rows={2}
        maxLength={500}
        value={note}
        disabled={pending}
        onChange={(e) => setNote(e.target.value)}
        placeholder="e.g. I had no internet at that time."
        aria-label="Why you missed the viva"
      />
      <button
        type="button"
        className="btn-primary mt-2"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError('');
            const r = await askNewVivaTimeAction(id, note);
            if (!r.ok) setError(r.error || 'Could not send.');
            else router.refresh();
          })
        }
      >
        {pending ? 'Sending…' : 'Ask for a new viva time'}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function DisputeBox({ id, until }: { id: number; until: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  if (!open) {
    return (
      <div className="rounded-xl bg-brand/5 p-3 text-sm">
        <p>Think this is a mistake? You can ask us to check again once, until {until}.</p>
        <button type="button" className="btn-ghost mt-2 text-xs" onClick={() => setOpen(true)}>Ask to check again</button>
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-xl bg-brand/5 p-3">
      <label className="block text-sm font-semibold">
        Why should we check again?
        <textarea className="input mt-1 min-h-24" dir="auto" maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-primary text-sm"
          disabled={pending || text.trim().length < 20}
          onClick={() =>
            start(async () => {
              const r = await disputeLorRequest(id, text);
              if (!r.ok) setError(r.error || 'Could not send.');
              else router.refresh();
            })
          }
        >
          {pending ? 'Sending…' : 'Send'}
        </button>
        <button type="button" className="btn-ghost text-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <p className="text-xs text-muted">At least 20 characters. You can only do this once.</p>
    </div>
  );
}

/**
 * The signed letter: one download. The file stays in this page's memory, so if the phone did not keep it the
 * student can save it again without asking the office (until they leave the page).
 */
export function LetterBox({ id, name, left, printed }: { id: number; name: string; left: number; printed: boolean }) {
  const router = useRouter();
  const [file, setFile] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const get = async () => {
    if (!confirm('Download your letter now? It can be downloaded once, so keep the file safe.')) return;
    setBusy(true);
    setError('');
    try {
      const r = await fetch(`/api/lor/${id}/letter`, { method: 'POST', cache: 'no-store' });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setError(d.error || 'Could not download. Try again.');
      } else {
        const blob = await r.blob();
        setFile(blob);
        await saveFile(blob, `${name}.pdf`);
      }
      router.refresh();
    } catch {
      setError('No connection. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-200/30">
      {file ? (
        <>
          <p className="text-sm font-semibold text-emerald-800">Your letter is downloaded</p>
          <p className="mt-0.5 text-xs text-emerald-800">Check your downloads and keep the file safe. If it is not there, save it again before you leave this page.</p>
          <button type="button" className="btn-ghost mt-2 min-h-11" onClick={() => void saveFile(file, `${name}.pdf`)}><Download size={16} /> Save again</button>
        </>
      ) : left > 0 ? (
        <>
          <p className="text-sm font-semibold text-emerald-800">Signed letter (PDF)</p>
          <p className="mt-0.5 text-xs text-emerald-800">You can download it once.{printed ? ' The office will send your printed copy separately.' : ''}</p>
          <button type="button" className="btn-primary mt-2 min-h-11" disabled={busy} onClick={get}><Download size={16} /> {busy ? 'Downloading…' : 'Download letter'}</button>
        </>
      ) : (
        <p className="text-xs text-emerald-800">You have downloaded this letter. Lost the file? <Link href="/dashboard/support/new" className="font-semibold underline">Ask us for another copy</Link>.</p>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Check, X } from 'lucide-react';
import { answerLorDispute, decideLorRequest, dropViva, setViva } from '@/app/actions/lor';
import { VivaButton } from '@/app/dashboard/lor/LorActions';

type Res = { ok: boolean; error?: string };

export function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<Res>, done: string) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      if (!r.ok) return setMsg({ ok: false, text: r.error || 'Could not save.' });
      setMsg({ ok: true, text: done });
      router.refresh();
    });
  const note = msg && <p role="status" className={`text-xs ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>;
  return { pending, run, note };
}

/** "2026-12-24T16:00" in Pakistan time, for the date-time box. */
const pkInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16) : '');

export function VivaPanel({ id, status, vivaAt, vivaMin, account, accounts, zoomReady }: {
  id: number; status: string; vivaAt: string | null; vivaMin: number | null; account: number | null;
  accounts: { id: number; label: string }[]; zoomReady: boolean;
}) {
  const { pending, run, note } = useRun();
  const [when, setWhen] = useState(pkInput(vivaAt));
  const [min, setMin] = useState(String(vivaMin ?? 15));
  const [acc, setAcc] = useState(account === null ? '' : String(account));
  const open = status === 'pending' || status === 'viva';
  if (!open) return null;
  return (
    <section className="card space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-bold tracking-tight"><CalendarClock size={17} className="text-brand" /> Viva</h2>
      {status === 'viva' && (
        <div className="flex flex-wrap items-center gap-2">
          <VivaButton id={id} label="Start viva in Zoom" />
          <button type="button" className="btn-ghost text-xs" disabled={pending}
            onClick={() => confirm('Cancel this viva? The Zoom meeting is removed and the student is told.') && run(() => dropViva(id), 'Viva cancelled.')}>
            Cancel viva
          </button>
        </div>
      )}
      {!zoomReady && <p className="text-xs text-red-600">Zoom keys are not set on the server, so a viva cannot be made yet.</p>}
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">
          Date and time (Pakistan)
          <input type="datetime-local" className="input py-1.5" value={when} onChange={(e) => setWhen(e.target.value)} />
        </label>
        <label className="text-xs text-muted">
          Length (minutes)
          <input type="number" min={5} max={120} className="input w-24 py-1.5" value={min} onChange={(e) => setMin(e.target.value)} />
        </label>
        <label className="text-xs text-muted">
          Zoom account
          <select className="input py-1.5" value={acc} onChange={(e) => setAcc(e.target.value)}>
            <option value="">Main account</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </label>
        <button type="button" className="btn-primary py-1.5" disabled={pending || !when || !zoomReady}
          onClick={() => run(() => setViva(id, when, Number(min), acc), status === 'viva' ? 'Viva moved; the student is told.' : 'Viva set; the student is told.')}>
          {pending ? 'Making the Zoom meeting…' : status === 'viva' ? 'Move viva' : 'Set viva'}
        </button>
      </div>
      <p className="text-xs text-muted">A Zoom meeting is made like a class meeting (opens 15 minutes early, with a waiting room). The student gets an email now, and a phone notification when the join opens, at the viva time, and when you start it.</p>
      {note}
    </section>
  );
}

export function DecisionPanel({ id, status }: { id: number; status: string }) {
  const { pending, run, note: msg } = useRun();
  const [text, setText] = useState('');
  if (status !== 'pending' && status !== 'viva') return null;
  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-bold tracking-tight">Decision</h2>
      <label className="block text-xs text-muted">
        Note for the student (needed when not approving)
        <textarea className="input mt-1 min-h-20 text-sm" dir="auto" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary py-1.5" disabled={pending}
          onClick={() => confirm('Approve this LoR request?') && run(() => decideLorRequest(id, true, text), 'Approved; the student is told.')}>
          <Check size={15} /> Approve
        </button>
        <button type="button" className="btn-ghost py-1.5 text-red-700" disabled={pending || text.trim().length < 5}
          onClick={() => confirm('Not approve this request? The student sees your note and can ask once to check again.') && run(() => decideLorRequest(id, false, text), 'Marked not approved; the student is told.')}>
          <X size={15} /> Not approve
        </button>
      </div>
      {msg}
    </section>
  );
}

export function DisputePanel({ id }: { id: number }) {
  const { pending, run, note } = useRun();
  const [text, setText] = useState('');
  return (
    <div className="mt-3 space-y-2">
      <label className="block text-xs text-muted">
        Reply to the student
        <textarea className="input mt-1 min-h-20 text-sm" dir="auto" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary py-1.5" disabled={pending || text.trim().length < 5}
          onClick={() => run(() => answerLorDispute(id, true, text), 'Accepted; the request is open again.')}>
          Accept, check again
        </button>
        <button type="button" className="btn-ghost py-1.5" disabled={pending || text.trim().length < 5}
          onClick={() => confirm('Keep the decision?') && run(() => answerLorDispute(id, false, text), 'Answered; the decision stays.')}>
          Keep the decision
        </button>
      </div>
      {note}
    </div>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { Check, PackageCheck, Truck, Undo2, X } from 'lucide-react';
import { setRequestStatus } from '@/app/actions/certificates';

type Status = 'pending' | 'printed' | 'posted' | 'cancelled';
const LABEL: Record<Status, string> = { pending: 'New', printed: 'Printed', posted: 'Posted', cancelled: 'Cancelled' };
const STYLE: Record<Status, string> = {
  pending: 'bg-amber-100 text-amber-800',
  printed: 'bg-sky-100 text-sky-800',
  posted: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-gray-100 text-gray-600',
};

/**
 * The next step for a printed-copy request, one at a time:
 * New → print it → "Mark as printed" → add the tracking number → "Mark as posted".
 * The student sees each step on their certificates page.
 */
export function RequestSteps({ id, status, note }: { id: number; status: Status; note: string }) {
  const [pending, start] = useTransition();
  const [tracking, setTracking] = useState(note);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const go = (s: Status, n = note) =>
    start(async () => {
      setError('');
      setDone('');
      const r = await setRequestStatus(id, s, n);
      if (!r.ok) setError(r.error);
      else setDone(`Saved: now ${LABEL[s]}`);
    });

  return (
    <div className="space-y-2 text-xs">
      <p className="font-semibold">
        Status: <span className={`rounded-full px-2 py-0.5 ${STYLE[status]}`}>{LABEL[status]}</span>
        {pending && <span className="ml-2 font-normal text-muted">Saving…</span>}
      </p>
      {status === 'pending' && (
        <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending} onClick={() => go('printed')}>
          <Check size={14} /> Mark as printed
        </button>
      )}
      {status === 'printed' && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input w-48 py-1 text-xs"
            placeholder="Courier and tracking number"
            maxLength={300}
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
          />
          <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending || !tracking.trim()} onClick={() => go('posted', tracking)}>
            <Truck size={14} /> Mark as posted
          </button>
        </div>
      )}
      {status === 'posted' && (
        <p className="flex items-center gap-1.5 font-semibold text-emerald-700">
          <PackageCheck size={14} /> Done{note ? ` · ${note}` : ''}
        </p>
      )}
      {status !== 'cancelled' && status !== 'posted' && (
        <div className="flex flex-wrap gap-3 text-muted">
          {status === 'printed' && (
            <button type="button" className="inline-flex items-center gap-1 hover:text-ink" disabled={pending} onClick={() => go('pending')}>
              <Undo2 size={12} /> Back to new
            </button>
          )}
          <button
            type="button"
            className="inline-flex items-center gap-1 hover:text-red-700"
            disabled={pending}
            onClick={() => confirm('Cancel this printed copy request? The student can ask again.') && go('cancelled')}
          >
            <X size={12} /> Cancel request
          </button>
        </div>
      )}
      {status === 'posted' && (
        <button type="button" className="inline-flex items-center gap-1 text-muted hover:text-ink" disabled={pending} onClick={() => go('printed')}>
          <Undo2 size={12} /> Not posted yet
        </button>
      )}
      {done && !pending && <p role="status" className="font-semibold text-emerald-700">{done}</p>}
      {error && <p role="alert" className="text-red-600">{error}</p>}
    </div>
  );
}

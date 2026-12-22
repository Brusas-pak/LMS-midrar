'use client';

import { useState, useTransition } from 'react';
import { Clock } from 'lucide-react';
import { requestMoreTime } from '@/app/actions/accessRequests';

/** On an ended course: ask the office for more time (with an optional short note). */
export function MoreTime({ batchId, ask }: { batchId: number; ask: 'pending' | 'approved' | 'declined' | null }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(ask === 'pending');
  const [error, setError] = useState('');
  const [pending, start] = useTransition();

  if (sent)
    return (
      <p className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800">
        <Clock size={13} /> Asked for more time. The office will reply.
      </p>
    );
  if (!open)
    return (
      <div className="space-y-1">
        {ask === 'declined' && <p className="text-xs text-muted">Your last request was declined.</p>}
        <button type="button" className="btn-ghost w-full justify-center py-1.5 text-xs" onClick={() => setOpen(true)}>
          <Clock size={14} /> Ask for more time
        </button>
      </div>
    );
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError('');
          const r = await requestMoreTime(batchId, note);
          if (r.ok) setSent(true);
          else setError(r.error ?? 'Could not send.');
        });
      }}
    >
      <textarea
        className="input min-h-14 text-xs"
        dir="auto"
        maxLength={500}
        placeholder="Why do you need more time? (optional)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary flex-1 justify-center py-1.5 text-xs" disabled={pending}>{pending ? 'Sending…' : 'Send'}</button>
        <button type="button" className="btn-ghost py-1.5 text-xs" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

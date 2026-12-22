'use client';

import { useState, useTransition } from 'react';
import { Check, X } from 'lucide-react';
import { setApproval } from '@/app/actions/users';
import { answerPasswordRequest } from '@/app/actions/pwRequests';
import { answerAccessRequest } from '@/app/actions/accessRequests';

/** Approve or reject one new sign-up. */
export function ApprovalButtons({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const act = (d: 'approved' | 'rejected') => {
    if (d === 'rejected' && !confirm('Reject this account? They will not be able to sign in.')) return;
    start(async () => {
      const r = await setApproval(id, d);
      setDone(r.ok ? (d === 'approved' ? 'Approved' : 'Rejected') : r.error ?? 'Could not save.');
    });
  };
  if (done) return <span className="text-xs font-semibold text-muted">{done}</span>;
  return (
    <span className="flex gap-2">
      <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending} onClick={() => act('approved')}>
        <Check size={14} /> Approve
      </button>
      <button type="button" className="btn-ghost px-3 py-1.5 text-xs" disabled={pending} onClick={() => act('rejected')}>
        <X size={14} /> Reject
      </button>
    </span>
  );
}

/** Approve (emails the student a link to choose a new password) or reject a password request. */
export function PasswordRequestButtons({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const act = (approve: boolean) =>
    start(async () => {
      const r = await answerPasswordRequest(id, approve);
      setDone(r.ok ? (approve ? 'Link emailed' : 'Rejected') : (r.error ?? 'Could not save.'));
    });
  if (done) return <span className="text-xs font-semibold text-muted">{done}</span>;
  return (
    <span className="flex gap-2">
      <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending} onClick={() => act(true)}>
        <Check size={14} /> Approve, email link
      </button>
      <button type="button" className="btn-ghost px-3 py-1.5 text-xs" disabled={pending} onClick={() => act(false)}>
        <X size={14} /> Reject
      </button>
    </span>
  );
}

/** Give a student more time on an ended course (pick the new last day), or decline. */
export function MoreTimeButtons({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [until, setUntil] = useState(() => {
    const d = new Date(Date.now() + 30 * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(d);
  });
  const act = (approve: boolean) =>
    start(async () => {
      setError('');
      const r = await answerAccessRequest(id, approve, until);
      if (r.ok) setDone(approve ? `Open until ${until}` : 'Declined');
      else setError(r.error ?? 'Could not save.');
    });
  if (done) return <span className="text-xs font-semibold text-muted">{done}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <label className="text-xs text-muted">
        Open until{' '}
        <input type="date" className="input inline-block w-auto py-1 text-xs" value={until} onChange={(e) => setUntil(e.target.value)} />
      </label>
      <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending} onClick={() => act(true)}>
        <Check size={14} /> Give more time
      </button>
      <button type="button" className="btn-ghost px-3 py-1.5 text-xs" disabled={pending} onClick={() => act(false)}>
        <X size={14} /> Decline
      </button>
      {error && <span className="w-full text-xs text-red-600">{error}</span>}
    </span>
  );
}

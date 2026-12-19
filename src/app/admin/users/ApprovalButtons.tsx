'use client';

import { useState, useTransition } from 'react';
import { Check, X } from 'lucide-react';
import { setApproval } from '@/app/actions/users';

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

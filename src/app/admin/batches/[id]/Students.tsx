'use client';

import { useActionState, useState, useTransition } from 'react';
import { enrollStudent, setEnrollmentStatus } from '@/app/actions/content';
import { SubmitButton } from '@/components/forms';

export type Enrolled = {
  id: number;
  name: string;
  email: string;
  status: string;
  expires: string;
  expired: boolean;
  watched: number; // videos completed
};

export function Students({ batchId, rows, canEdit }: { batchId: number; rows: Enrolled[]; canEdit: boolean }) {
  const [state, action] = useActionState(enrollStudent, undefined);
  return (
    <div>
      {canEdit && (
        <form action={action} className="space-y-2">
          <input type="hidden" name="batch_id" value={batchId} />
          <input name="email" type="email" required placeholder="Student email" className="input py-1.5" />
          <div className="flex items-center gap-2">
            <label className="shrink-0 text-xs text-muted" htmlFor="expires_at">Expires</label>
            <input id="expires_at" name="expires_at" type="date" className="input py-1.5" />
          </div>
          <SubmitButton className="btn-primary w-full py-1.5">Enroll student</SubmitButton>
          {state?.error && <p className="text-xs text-red-600">{state.error}</p>}
          {state?.done && <p className="text-xs text-emerald-700">{state.done}</p>}
        </form>
      )}
      <ul className="mt-3 divide-y divide-line text-sm">
        {rows.length === 0 && <li className="py-2 text-xs text-muted">No students enrolled yet.</li>}
        {rows.map((r) => (
          <Row key={r.id} row={r} canEdit={canEdit} />
        ))}
      </ul>
    </div>
  );
}

function Row({ row, canEdit }: { row: Enrolled; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const blocked = row.status === 'blocked';
  const toggle = () =>
    start(async () => {
      setError('');
      const r = await setEnrollmentStatus(row.id, blocked ? 'allowed' : 'blocked');
      if (!r.ok) setError(r.error);
    });
  return (
    <li className="py-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{row.name}</p>
          <p className="truncate text-xs text-muted">
            {row.email}
            {row.expires && ` · until ${row.expires}`}
            {` · ${row.watched} video${row.watched === 1 ? '' : 's'} done`}
          </p>
        </div>
        {blocked ? (
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">Blocked</span>
        ) : row.expired ? (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">Expired</span>
        ) : null}
        {canEdit && (
          <button type="button" onClick={toggle} disabled={pending} className="text-xs text-muted hover:text-brand-dark">
            {blocked ? 'Allow' : 'Block'}
          </button>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </li>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { reopenExpired } from '@/app/actions/courses';

/** Shown while the batch is still running but some students' own access has already ended. */
export function ReopenExpired({ batchId, count, until }: { batchId: number; count: number; until: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const who = count === 1 ? '1 student' : `${count} students`;
  const to = until ? `until ${until}` : 'with no end date';
  return (
    <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
      <p>Access has ended for {who}, but the batch is still running.</p>
      <button
        type="button"
        className="btn-primary mt-2 py-1.5 text-xs"
        disabled={pending}
        onClick={() => {
          if (!confirm(`Give ${who} access ${to}?`)) return;
          start(async () => {
            const r = await reopenExpired(batchId);
            setError(r.ok ? '' : r.error);
            if (r.ok) router.refresh();
          });
        }}
      >
        {pending ? 'Saving…' : `Give access ${to}`}
      </button>
      {error && <p className="mt-1 text-red-600">{error}</p>}
    </div>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setBatchTrainers } from '@/app/actions/courses';

/** Pick who teaches this batch (shown on the public course cards). */
export function Trainers({ batchId, all, chosen }: { batchId: number; all: { id: number; name: string; subjects: string }[]; chosen: number[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState(chosen);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState('');
  if (!all.length) return <p className="text-sm text-muted">No trainers yet. Add a user with the Trainer role first.</p>;
  const changed = [...picked].sort().join() !== [...chosen].sort().join();
  return (
    <div className="space-y-1">
      {all.map((t) => (
        <label key={t.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-sm hover:bg-paper">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#f48a33]"
            checked={picked.includes(t.id)}
            onChange={() => setPicked(picked.includes(t.id) ? picked.filter((x) => x !== t.id) : [...picked, t.id])}
          />
          <span className="min-w-0">{t.name}{t.subjects && <span className="block text-left text-xs text-muted" dir="auto">{t.subjects}</span>}</span>
        </label>
      ))}
      {changed && (
        <button
          type="button"
          className="btn-primary mt-2 w-full"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await setBatchTrainers(batchId, picked);
              setMsg(r.ok ? 'Saved.' : r.error);
              if (r.ok) router.refresh();
            })
          }
        >
          Save teachers
        </button>
      )}
      {msg && <p className="text-xs text-muted">{msg}</p>}
    </div>
  );
}

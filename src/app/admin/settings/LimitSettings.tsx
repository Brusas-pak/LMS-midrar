'use client';

import { useState, useTransition } from 'react';
import { saveLoginLimit } from '@/app/actions/limits';

export function LoginLimit({ value, canEdit }: { value: number; canEdit: boolean }) {
  const [v, setV] = useState(value);
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();
  if (!canEdit) return <p className="text-sm"><b>{value}</b> device{value === 1 ? '' : 's'} at a time. Only the super admin can change it.</p>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <select
        className="input w-auto py-1.5"
        aria-label="Devices a student may sign in on"
        value={v}
        disabled={pending}
        onChange={(e) => {
          const n = Number(e.target.value);
          setV(n);
          setMsg('');
          start(async () => {
            const r = await saveLoginLimit(n);
            setMsg(r.ok ? 'Saved' : (r.error ?? 'Not saved'));
          });
        }}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>{n} device{n === 1 ? '' : 's'}</option>
        ))}
      </select>
      {msg && <span className="text-muted">{msg}</span>}
    </div>
  );
}

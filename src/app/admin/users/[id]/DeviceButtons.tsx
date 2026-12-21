'use client';

import { useState, useTransition } from 'react';
import { LogOut } from 'lucide-react';
import { signOutDevice } from '@/app/actions/devices';

export function SignOutButton({ userId, sessionId, label }: { userId: number; sessionId: number | null; label: string }) {
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState('');
  if (ask)
    return (
      <span className="ml-auto flex items-center gap-2 text-xs">
        <span className="text-muted">{sessionId === null ? 'Sign out every device?' : 'Sign out this device?'}</span>
        <button
          type="button"
          className="rounded-lg bg-red-600 px-2 py-1 font-semibold text-white disabled:opacity-60"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await signOutDevice(userId, sessionId);
              if (!r.ok) setMsg(r.error);
              setAsk(false);
            })
          }
        >
          {pending ? '…' : 'Yes'}
        </button>
        <button type="button" className="text-muted underline" onClick={() => setAsk(false)}>No</button>
      </span>
    );
  return (
    <span className="ml-auto flex items-center gap-2">
      {msg && <span className="text-xs text-red-600">{msg}</span>}
      <button type="button" onClick={() => setAsk(true)} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs text-muted hover:border-red-300 hover:text-red-600">
        <LogOut size={13} /> {label}
      </button>
    </span>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, Lock } from 'lucide-react';
import { lockZoomPage, openZoomPage, setZoomPassword } from '@/app/actions/zoomVault';

/** Unlock form, first-time password form, or (with `change`) the change-password form. */
export function VaultGate({ first, change }: { first?: boolean; change?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(!change);
  const making = first || change;

  if (change && !open)
    return (
      <button type="button" className="btn-ghost text-sm" onClick={() => setOpen(true)}>
        <KeyRound size={15} /> Change this page&apos;s password
      </button>
    );

  return (
    <form
      className="card space-y-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg('');
        start(async () => {
          const r = making ? await setZoomPassword(pw, again) : await openZoomPage(pw);
          if (!r.ok) return setMsg(r.error);
          setPw('');
          setAgain('');
          if (change) {
            setOpen(false);
            setMsg('');
          }
          router.refresh();
        });
      }}
    >
      <p className="flex items-center gap-2 font-bold tracking-tight">
        <Lock size={17} className="text-brand" />
        {first ? 'Set a password for this page' : change ? 'New password for this page' : 'This page is locked'}
      </p>
      <p className="text-sm text-muted">
        {making
          ? 'A separate password, not your sign-in password: at least 10 characters with letters and numbers. Keep it with you only.'
          : 'Enter this page’s own password. It stays open for 15 minutes.'}
      </p>
      <input className="input" type="password" autoComplete={making ? 'new-password' : 'current-password'} aria-label="Password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} required />
      {making && <input className="input" type="password" autoComplete="new-password" aria-label="Password again" placeholder="Password again" value={again} onChange={(e) => setAgain(e.target.value)} required />}
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={pending}>{pending ? 'Please wait…' : making ? 'Save password' : 'Open'}</button>
        {change && <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>}
      </div>
    </form>
  );
}

export function LockButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="text-sm font-semibold underline" disabled={pending} onClick={() => start(async () => { await lockZoomPage(); router.refresh(); })}>
      Lock now
    </button>
  );
}

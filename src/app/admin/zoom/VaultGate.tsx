'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { DoorClosed, KeyRound, Lock } from 'lucide-react';
import { lockRoom, lockZoomPage, openRoom, openZoomPage, saveDoorCode, setZoomPassword } from '@/app/actions/zoomVault';

/** Unlock form, first-time password form, or (with `change`) the change-password form. */
export function VaultGate({ first, change, room }: { first?: boolean; change?: boolean; room?: boolean }) {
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
          const r = making ? await setZoomPassword(pw, again) : room ? await openRoom(pw) : await openZoomPage(pw);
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

/**
 * "Lock now", and the clock: when the pass ends (or Lock now is pressed) the page goes back to the panel,
 * so nothing stays on screen. Uses the end time, not a running count, so a sleeping tab also leaves on wake.
 */
export function LockButton({ room, seconds }: { room?: boolean; seconds: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    const end = Date.now() + seconds * 1000;
    const leave = () => router.replace('/admin');
    const check = () => {
      if (Date.now() >= end) leave();
    };
    const t = setTimeout(leave, Math.max(0, seconds * 1000));
    const iv = setInterval(check, 15_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
      document.removeEventListener('visibilitychange', check);
    };
  }, [seconds, router]);
  return (
    <button
      type="button"
      className="text-sm font-semibold underline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await (room ? lockRoom() : lockZoomPage());
          router.replace('/admin');
        })
      }
    >
      Lock now
    </button>
  );
}

/** The phrase that, typed into "Find by ID" by the super admin, opens the security room. */
export function DoorCodeForm({ set }: { set: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState('');
  if (!open)
    return (
      <button type="button" className="btn-ghost text-sm" onClick={() => setOpen(true)}>
        <DoorClosed size={15} /> {set ? 'Change the hidden door code' : 'Set the hidden door code'}
      </button>
    );
  return (
    <form
      className="card space-y-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg('');
        start(async () => {
          const r = await saveDoorCode(code, again);
          if (!r.ok) return setMsg(r.error);
          setCode('');
          setAgain('');
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <p className="flex items-center gap-2 font-bold tracking-tight"><DoorClosed size={17} className="text-brand" /> Hidden door code</p>
      <p className="text-sm text-muted">
        Type this phrase into &quot;Find by ID&quot; on Course Management to open the security room. It works only for you; for anyone else it is just &quot;not found&quot;. 8 or more characters, not like an ID. The room still asks for this page&apos;s password.
      </p>
      <input className="input" type="password" autoComplete="off" aria-label="Door code" placeholder="Door code" value={code} onChange={(e) => setCode(e.target.value)} required />
      <input className="input" type="password" autoComplete="off" aria-label="Door code again" placeholder="Door code again" value={again} onChange={(e) => setAgain(e.target.value)} required />
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={pending}>{pending ? 'Please wait…' : 'Save code'}</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

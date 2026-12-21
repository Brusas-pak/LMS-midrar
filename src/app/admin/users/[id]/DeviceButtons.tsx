'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Laptop, Lock, LogOut, Radio, Smartphone, Tablet } from 'lucide-react';
import { revealDevices, signOutDevice } from '@/app/actions/devices';
import type { DeviceView } from '@/lib/userDevices';

const ICON = { Mobile: Smartphone, Tablet, Computer: Laptop } as const;

export function SignOutButton({ userId, sessionId, label, onDone }: { userId: number; sessionId: number | null; label: string; onDone?: () => void }) {
  const router = useRouter();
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
              setAsk(false);
              if (!r.ok) return setMsg(r.error);
              if (onDone) onDone();
              else router.refresh();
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

/**
 * Locked until the admin types their own sign-in password. The list is held only in this page:
 * leaving the page, reloading or pressing the eye again locks it.
 */
export function DevicesPanel({ userId, count, canSignOut }: { userId: number; count: number; canSignOut: boolean }) {
  const [view, setView] = useState<DeviceView | null>(null);
  const [asking, setAsking] = useState(false);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();
  const shown = view ? view.rows.length : count;

  return (
    <div className="card mt-5 p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="font-bold tracking-tight">Signed-in devices</p>
        <span className="rounded-full bg-paper px-2 text-xs text-muted">{shown}</span>
        <button
          type="button"
          onClick={() => (view ? setView(null) : setAsking((a) => !a))}
          className="inline-flex size-8 items-center justify-center rounded-lg border border-line text-muted hover:text-ink"
          title={view ? 'Hide' : 'Show (asks your password)'}
          aria-label={view ? 'Hide devices' : 'Show devices'}
        >
          {view ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
        {view && canSignOut && view.rows.length > 1 && <SignOutButton userId={userId} sessionId={null} label="Sign out all" onDone={() => setView({ rows: [], loose: view.loose })} />}
      </div>

      {!view && !asking && (
        <p className="flex items-center gap-2 text-sm text-muted"><Lock size={14} /> Hidden. Press the eye and type your own password to see devices, places and IPs.</p>
      )}
      {!view && asking && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setMsg('');
            start(async () => {
              const r = await revealDevices(userId, pw);
              setPw('');
              if (!r.ok) return setMsg(r.error);
              setView(r.view);
              setAsking(false);
            });
          }}
        >
          <input className="input max-w-64 py-1.5" type="password" autoComplete="current-password" aria-label="Your password" placeholder="Your sign-in password" value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus />
          <button className="btn-primary py-1.5" disabled={pending}>{pending ? '…' : 'Show'}</button>
          {msg && <span className="text-sm text-red-600">{msg}</span>}
        </form>
      )}

      {view && (
        <>
          {view.loose.map((l, i) => (
            <p key={i} className="mb-2 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              <Radio size={15} className="animate-pulse" /> In a live class now: {l}
            </p>
          ))}
          {view.rows.length === 0 ? (
            <p className="text-sm text-muted">Not signed in on any device.</p>
          ) : (
            <ul className="divide-y divide-line">
              {view.rows.map((s) => {
                const Icon = ICON[s.kind as keyof typeof ICON] ?? Laptop;
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-paper text-muted"><Icon size={17} /></span>
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-semibold">
                        {s.device}
                        {s.mine && <span className="ml-2 rounded-full bg-brand-soft px-2 text-xs text-brand-dark">this browser</span>}
                      </p>
                      <p className="text-xs text-muted">{s.where} · signed in {s.signedIn} · active {s.active}</p>
                      {s.live && (
                        <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 text-xs font-semibold text-red-700">
                          <Radio size={12} className="animate-pulse" /> Live class now: {s.live}
                        </p>
                      )}
                    </div>
                    {canSignOut && (
                      <SignOutButton userId={userId} sessionId={s.id} label="Sign out" onDone={() => setView({ ...view, rows: view.rows.filter((r) => r.id !== s.id) })} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { resetTwoStep } from '@/app/actions/twoStep';
import { FormError } from '@/components/forms';

/** Super admin only: for a person who lost their phone and their backup codes. */
export function TwoStepReset({ userId, on, self }: { userId: number; on: boolean; self: boolean }) {
  const [asking, setAsking] = useState(false);
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        const r = await resetTwoStep(userId, pw);
        setPw('');
        if (r.ok) { setAsking(false); setError(''); } else setError(r.error);
      } catch { setError('No connection. Please try again.'); }
    });
  };
  return (
    <section className="card mt-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold tracking-tight">Two-step sign-in</h2>
          <p className="mt-0.5 text-sm text-muted">{on ? 'On. A code from their phone is needed to sign in.' : 'Off. They are asked to set it up when they sign in.'}</p>
        </div>
        {on && !self && !asking && <button type="button" onClick={() => setAsking(true)} className="btn-ghost min-h-11 border border-line">Reset</button>}
      </div>
      {asking && (
        <form onSubmit={submit} className="mt-4 space-y-3 border-t border-line pt-4">
          <p className="text-sm">Reset only after you have spoken to this person. They are signed out everywhere and must link a phone at their next sign-in.</p>
          <label className="block max-w-sm"><span className="label">Your own password</span><input type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} className="input" /></label>
          <FormError message={error} />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary min-h-11">{busy ? 'Please wait…' : 'Reset two-step'}</button>
            <button type="button" onClick={() => { setAsking(false); setError(''); setPw(''); }} className="btn-ghost min-h-11">Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}

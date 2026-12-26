'use client';

import { useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Copy } from 'lucide-react';
import { notNow, submitCode, submitSetup } from '@/app/actions/twoStep';
import { BackupCodes } from '@/components/BackupCodes';
import { FormError } from '@/components/forms';
import type { StepResult, StepView } from '@/lib/twoStep';

export function TwoStepForm({ view }: { view: StepView }) {
  const router = useRouter();
  const enter = () => { router.replace('/admin'); router.refresh(); };
  const [error, setError] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState('');
  const [trust, setTrust] = useState(false);
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, start] = useTransition();

  const run = (f: () => Promise<StepResult>) =>
    start(async () => {
      setError('');
      try {
        const r = await f();
        if (!r.ok) { setError(r.error); setCode(''); return; }
        if (r.codes) setCodes(r.codes);
        else { setLeaving(true); enter(); }
      } catch {
        setError('No connection. Please try again.');
      }
    });

  if (codes) {
    return (
      <div className="space-y-4">
        <p className="text-center font-semibold">Two-step sign-in is on.</p>
        <p className="text-sm text-muted">Keep these backup codes somewhere safe, away from this phone. Each one signs you in once if your phone is lost. They are shown only now.</p>
        <BackupCodes codes={codes} />
        <button type="button" onClick={enter} className="btn-primary h-12 w-full text-base font-bold">I saved them, continue</button>
      </div>
    );
  }
  if (view.kind === 'none') {
    // Also the moment between a finished step and the next page.
    if (leaving || busy) return <p className="text-center text-sm text-muted">Signing in…</p>;
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-muted">This page has expired. Sign in again to continue.</p>
        <Link href="/login" className="btn-primary h-12 w-full justify-center text-base font-bold">Back to sign in</Link>
      </div>
    );
  }
  if (view.kind === 'done') {
    if (leaving || busy) return <p className="text-center text-sm text-muted">Signing in…</p>;
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-muted">This step is finished. If you still need backup codes, make new ones in your profile.</p>
        <button type="button" onClick={enter} className="btn-primary h-12 w-full text-base font-bold">Continue</button>
      </div>
    );
  }

  const setup = view.kind === 'setup';
  const submit = (e: FormEvent) => { e.preventDefault(); run(() => (setup ? submitSetup(code, trust) : submitCode(code, trust))); };
  const copyKey = async () => { if (!setup) return; try { await navigator.clipboard.writeText(view.key); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch {} };
  const waiting = busy || leaving;

  return (
    <form onSubmit={submit} className="space-y-5">
      {setup ? (
        <ol className="space-y-5 text-sm">
          <li>
            <p className="font-semibold">1. Install Google Authenticator</p>
            <p className="mt-1 text-muted">{view.change ? 'On your new phone, from the Play Store or App Store.' : 'On your phone, from the Play Store or App Store. It is free.'}</p>
          </li>
          <li>
            <p className="font-semibold">2. Add your account to it</p>
            <p className="mt-1 text-muted">In the app press +, then scan this code. On the same phone, choose “Enter a setup key” and paste the key.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={view.qr} alt="QR code for the authenticator app" width={180} height={180} className="mx-auto mt-3 rounded-xl border border-line bg-white p-1.5" />
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-paper py-1.5 pl-3 pr-1.5">
              <code className="min-w-0 flex-1 text-[13px] font-semibold leading-snug tracking-wide">{view.key.match(/.{1,4}/g)!.join(' ')}</code>
              <button type="button" onClick={copyKey} className="btn-ghost min-h-11 shrink-0" aria-live="polite">{copied ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy key</>}</button>
            </div>
          </li>
          <li><p className="font-semibold">3. Type the 6-digit code it shows</p></li>
        </ol>
      ) : (
        <p className="text-center text-sm text-muted">{backup ? 'Type one of your backup codes. Each works once.' : 'Open your authenticator app and type the 6-digit code for Al Midrar LMS.'}</p>
      )}
      <input
        key={backup ? 'b' : 'c'}
        value={code}
        onChange={(e) => setCode(backup ? e.target.value.slice(0, 14) : e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode={backup ? 'text' : 'numeric'}
        autoComplete="one-time-code"
        autoCapitalize="characters"
        autoFocus={!setup}
        required
        aria-label={backup ? 'Backup code' : '6-digit code'}
        placeholder={backup ? 'ABCDE-FGHIJ' : '000000'}
        className="input h-14 text-center text-2xl font-semibold tracking-[0.25em]"
      />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} className="h-5 w-5 accent-[var(--brand)]" />
        Do not ask on this device for 30 days
      </label>
      <FormError message={error} />
      <button type="submit" disabled={waiting || code.length < 6} className="btn-primary h-12 w-full text-base font-bold">{waiting ? 'Please wait…' : setup ? 'Turn on' : 'Sign in'}</button>
      {setup && view.skipUntil && (
        <div className="text-center">
          <button type="button" disabled={waiting} onClick={() => run(notNow)} className="btn-ghost min-h-11">Not now</button>
          <p className="mt-1 text-xs text-muted">From {view.skipUntil} this step is needed to sign in.</p>
        </div>
      )}
      {!setup && (
        <div className="space-y-1 text-center">
          <button type="button" onClick={() => { setBackup(!backup); setCode(''); setError(''); }} className="btn-ghost min-h-11">{backup ? 'Use the app code' : 'Use a backup code'}</button>
          <p className="text-xs text-muted">Lost your phone and your codes? Ask the super admin to reset it.</p>
        </div>
      )}
    </form>
  );
}

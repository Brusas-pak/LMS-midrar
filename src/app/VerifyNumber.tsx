'use client';

import { useState, useTransition } from 'react';
import { Flag, Phone, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { checkNumber, reportNumber, type CheckResult } from '@/app/actions/officialNumbers';

/** Anyone can check whether a WhatsApp number or caller really belongs to Al Midrar, and report a fake one. */
export function VerifyNumber() {
  const [raw, setRaw] = useState('');
  const [res, setRes] = useState<CheckResult | null>(null);
  const [pending, start] = useTransition();
  const [note, setNote] = useState('');
  const [reported, setReported] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const check = (e: React.FormEvent) => {
    e.preventDefault();
    if (!raw.trim()) return;
    setReported(null);
    setReportOpen(false);
    start(async () => setRes(await checkNumber(raw)));
  };
  const report = () =>
    start(async () => {
      if (!res || !res.ok || res.official) return;
      const r = await reportNumber(res.phone, note);
      setReported(r.ok ? 'Thank you. The office will look into this number.' : r.error);
    });

  return (
    <section id="verify" className="scroll-mt-24 px-4 py-16 sm:px-6">
      <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">Stay safe</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight">Is this number really Al Midrar?</h2>
          <p className="mt-3 text-muted">
            Someone messaged or called you in our name? Check the number here before you share details or send money.
          </p>
          <ul className="mt-6 space-y-3 text-sm">
            {[
              'We never ask for fees in a personal bank account or wallet.',
              'We never ask for your password or a code sent to your phone.',
              'Not sure? Ask us at the numbers on this website.',
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-brand" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card relative overflow-hidden p-6 sm:p-8">
          <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-brand/15 blur-3xl" />
          <form onSubmit={check} className="relative">
            <label htmlFor="verify-number" className="text-sm font-semibold">WhatsApp or phone number</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Phone size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="verify-number"
                  className="input pl-9"
                  inputMode="tel"
                  autoComplete="off"
                  maxLength={30}
                  placeholder="+92 300 1234567"
                  value={raw}
                  onChange={(e) => {
                    setRaw(e.target.value);
                    setRes(null);
                  }}
                />
              </div>
              <button type="submit" className="btn-primary justify-center" disabled={pending || !raw.trim()}>
                {pending && !reportOpen ? 'Checking…' : 'Verify'}
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">Pakistan, USA, UK or any country: write it with the country code, or 03xx for Pakistan.</p>
          </form>

          <div aria-live="polite" className="relative">
            {res && !res.ok && <p className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{res.error}</p>}
            {res?.ok && res.official && (
              <div className="rise mt-5 flex gap-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
                <ShieldCheck size={28} className="shrink-0 text-emerald-600" />
                <div>
                  <p className="font-bold">Official Al Midrar number</p>
                  <p className="text-sm">
                    {res.phone} · {res.designation ? `${res.designation}, ${res.team}` : res.team}
                  </p>
                  <p className="mt-1 text-xs">
                    {[res.whatsapp && 'WhatsApp', res.calls && 'calls'].filter(Boolean).join(' and ') || 'Messages'} from this number are from us.
                    Still, we never ask for your password.
                  </p>
                </div>
              </div>
            )}
            {res?.ok && !res.official && (
              <div className="rise mt-5 rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900">
                <div className="flex gap-4">
                  <ShieldAlert size={28} className="shrink-0 text-red-600" />
                  <div>
                    <p className="font-bold">Not an official Al Midrar number</p>
                    <p className="text-sm">{res.phone} is not on our list. Do not send money or personal details to it.</p>
                  </div>
                </div>
                {reported ? (
                  <p className="mt-3 text-sm font-semibold">{reported}</p>
                ) : reportOpen ? (
                  <div className="mt-3 space-y-2">
                    <textarea
                      className="input min-h-20 bg-white"
                      maxLength={300}
                      placeholder="What did they say or ask for? (optional, no personal details)"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                    <button type="button" className="btn-primary" onClick={report} disabled={pending}>
                      <Flag size={15} /> {pending ? 'Sending…' : 'Send report'}
                    </button>
                  </div>
                ) : (
                  <button type="button" className="mt-3 inline-flex items-center gap-2 text-sm font-bold underline" onClick={() => setReportOpen(true)}>
                    <Flag size={15} /> Report this number to Al Midrar
                  </button>
                )}
              </div>
            )}
            {!res && (
              <p className="mt-5 flex items-center gap-2 text-sm text-muted">
                <ShieldQuestion size={16} /> The answer shows the team, never a person&rsquo;s details.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

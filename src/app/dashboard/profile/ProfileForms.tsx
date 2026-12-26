'use client';

import { useRef, useState, useTransition } from 'react';
import { LocationButton } from '@/components/LocationButton';
import { useKeepForm } from '@/components/useKeepForm';
import { PhoneNote, usePhoneCheck } from '@/components/usePhoneCheck';
import { KeyRound, UserRoundPen } from 'lucide-react';
import { updateProfile } from '@/app/actions/profile';
import { askNewPassword } from '@/app/actions/pwRequests';
import { FormError } from '@/components/forms';
import { PhoneInput } from '@/components/PhoneInput';

/** `only`: one of the two forms on its own page (the phone app); without it both (the website). */
export function ProfileForms(p: { name: string; phone: string; city: string; country: string; asked: boolean; only?: 'info' | 'password' }) {
  const { state: info, onSubmit: saveInfo, pending: infoPending } = useKeepForm(updateProfile);
  const phone = usePhoneCheck(info);
  const [asked, setAsked] = useState(p.asked);
  const [pwMsg, setPwMsg] = useState('');
  const [pwPending, startPw] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <div className="space-y-6">
      {p.only !== 'password' && <form ref={formRef} onSubmit={saveInfo} className="card rise p-6">
        <h2 className={`${p.only ? 'sr-only' : 'flex items-center gap-2'} text-lg font-bold tracking-tight`}><UserRoundPen size={19} className="text-brand" /> Edit profile</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Full name" name="name" defaultValue={p.name} required className="sm:col-span-2" />
          <div>
            <div><span className="label">WhatsApp number</span><PhoneInput defaultValue={p.phone} check={phone.props} /></div>
            <PhoneNote message={phone.message} />
          </div>
          <Field label="City" name="city" defaultValue={p.city} />
          <Field label="Country" name="country" defaultValue={p.country} />
          <div className="sm:col-span-2">
            <LocationButton
              hint="Fills in your city and country (only those are saved)"
              onPlace={(pl) => {
                // Only the city and country go into the form; the exact position is not kept.
                const f = formRef.current;
                if (!f) return;
                const set = (name: string, v: string) => {
                  const el = f.elements.namedItem(name);
                  if (v && el instanceof HTMLInputElement) el.value = v;
                };
                set('city', pl.city);
                set('country', pl.country);
              }}
            />
          </div>
        </div>
        <p className="mt-3 text-xs text-muted">To change your email, open a ticket in the Help center.</p>
        <div className="mt-4 flex items-center gap-3">
          <button className={`btn-primary ${p.only ? 'min-h-12 flex-1 justify-center' : ''}`} disabled={infoPending}>{infoPending ? 'Please wait…' : 'Save'}</button>
          {info?.ok && <span className="text-sm font-semibold text-emerald-600">{info.ok}</span>}
        </div>
        <div className="mt-3"><FormError message={phone.isPhoneError ? '' : info?.error} /></div>
      </form>}

      {p.only !== 'info' && <section className="card rise p-6" style={{ animationDelay: '80ms' }}>
        <h2 className={`${p.only ? 'sr-only' : 'flex items-center gap-2'} text-lg font-bold tracking-tight`}><KeyRound size={19} className="text-brand" /> Password</h2>
        {asked ? (
          <p className="mt-3 text-sm text-muted">
            Your request is with the Al Midrar office. Once they approve it, a link to choose a new password comes to your email (look in Spam too).
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-muted">To keep accounts safe, the office approves every password change. Ask here; after approval a link comes to your email.</p>
            <button
              type="button"
              className="btn-primary mt-4"
              disabled={pwPending}
              onClick={() =>
                startPw(async () => {
                  const r = await askNewPassword();
                  if (r.ok) setAsked(true);
                  else setPwMsg(r.error ?? 'Could not send. Try again.');
                })
              }
            >
              {pwPending ? 'Please wait…' : 'Ask for a new password'}
            </button>
            <div className="mt-3"><FormError message={pwMsg} /></div>
          </>
        )}
      </section>}
    </div>
  );
}

function Field({ label, className = '', ...props }: { label: string; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      <input {...props} className="input" />
    </label>
  );
}

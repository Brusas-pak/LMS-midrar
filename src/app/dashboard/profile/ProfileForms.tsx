'use client';

import { useActionState } from 'react';
import { useKeepForm } from '@/components/useKeepForm';
import { PhoneNote, usePhoneCheck } from '@/components/usePhoneCheck';
import { KeyRound, UserRoundPen } from 'lucide-react';
import { changePassword, updateProfile } from '@/app/actions/profile';
import { FormError, SubmitButton } from '@/components/forms';
import { PhoneInput } from '@/components/PhoneInput';

export function ProfileForms(p: { name: string; phone: string; city: string; country: string }) {
  const { state: info, onSubmit: saveInfo, pending: infoPending } = useKeepForm(updateProfile);
  const phone = usePhoneCheck(info);
  const [pw, savePw] = useActionState(changePassword, undefined);
  return (
    <div className="space-y-6">
      <form onSubmit={saveInfo} className="card rise p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight"><UserRoundPen size={19} className="text-brand" /> Edit profile</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Full name" name="name" defaultValue={p.name} required className="sm:col-span-2" />
          <div>
            <div><span className="label">WhatsApp number</span><PhoneInput defaultValue={p.phone} check={phone.props} /></div>
            <PhoneNote message={phone.message} />
          </div>
          <Field label="City" name="city" defaultValue={p.city} />
          <Field label="Country" name="country" defaultValue={p.country} />
        </div>
        <p className="mt-3 text-xs text-muted">To change your email, open a ticket in the Help center.</p>
        <div className="mt-4 flex items-center gap-3">
          <button className="btn-primary" disabled={infoPending}>{infoPending ? 'Please wait…' : 'Save'}</button>
          {info?.ok && <span className="text-sm font-semibold text-emerald-600">{info.ok}</span>}
        </div>
        <div className="mt-3"><FormError message={phone.isPhoneError ? '' : info?.error} /></div>
      </form>

      <form action={savePw} className="card rise p-6" style={{ animationDelay: '80ms' }}>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight"><KeyRound size={19} className="text-brand" /> Change password</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Current password" name="current" type="password" autoComplete="current-password" required className="sm:col-span-2" />
          <Field label="New password" name="password" type="password" autoComplete="new-password" required />
          <Field label="New password again" name="confirm" type="password" autoComplete="new-password" required />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <SubmitButton className="btn-primary">Change password</SubmitButton>
          {pw?.ok && <span className="text-sm font-semibold text-emerald-600">{pw.ok}</span>}
        </div>
        <div className="mt-3"><FormError message={pw?.error} /></div>
      </form>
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

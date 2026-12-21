'use client';

import { useActionState } from 'react';
import { KeyRound } from 'lucide-react';
import { changePassword } from '@/app/actions/profile';
import { FormError, SubmitButton } from '@/components/forms';

export function PasswordForm() {
  const [pw, savePw] = useActionState(changePassword, undefined);
  return (
    <form action={savePw} className="card h-fit p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight"><KeyRound size={19} className="text-brand" /> Change password</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2"><span className="label">Current password</span><input name="current" type="password" autoComplete="current-password" required className="input" /></label>
        <label className="block"><span className="label">New password</span><input name="password" type="password" autoComplete="new-password" required className="input" /></label>
        <label className="block"><span className="label">New password again</span><input name="confirm" type="password" autoComplete="new-password" required className="input" /></label>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <SubmitButton className="btn-primary">Change password</SubmitButton>
        {pw?.ok && <span className="text-sm font-semibold text-emerald-600">{pw.ok}</span>}
      </div>
      <div className="mt-3"><FormError message={pw?.error} /></div>
    </form>
  );
}

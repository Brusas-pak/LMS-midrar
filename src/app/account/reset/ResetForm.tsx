'use client';

import { useActionState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { resetPassword } from '@/app/actions/auth';
import { FormError, SubmitButton } from '@/components/forms';
import { IconField } from '@/components/IconField';

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPassword, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="t" value={token} />
      <IconField icon={<LockKeyhole size={19} />} name="password" type="password" autoComplete="new-password" required placeholder="New password" aria-label="New password" />
      <IconField icon={<LockKeyhole size={19} />} name="confirm" type="password" autoComplete="new-password" required placeholder="New password again" aria-label="New password again" />
      <FormError message={state?.error} />
      <SubmitButton className="btn-primary h-12 w-full text-base font-bold uppercase tracking-wide">Save new password</SubmitButton>
    </form>
  );
}

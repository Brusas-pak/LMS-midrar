'use client';

import { useActionState } from 'react';
import { LockKeyhole, Mail } from 'lucide-react';
import { login } from '@/app/actions/auth';
import { FormError, SubmitButton } from '@/components/forms';
import { IconField } from '@/components/IconField';
import { INSTITUTE } from '@/lib/institute';

export function LoginForm() {
  const [state, action] = useActionState(login, undefined);
  const help = `https://wa.me/${INSTITUTE.whatsapp}?text=${encodeURIComponent('Assalamu alaikum, I forgot my Al Midrar LMS password.')}`;
  return (
    <form action={action} className="space-y-4">
      <IconField icon={<Mail size={19} />} name="email" type="email" autoComplete="email" required placeholder="Email" aria-label="Email" />
      <IconField icon={<LockKeyhole size={19} />} name="password" type="password" autoComplete="current-password" required placeholder="Password" aria-label="Password" />
      <a href={help} target="_blank" rel="noopener noreferrer" className="inline-block text-sm font-semibold text-brand hover:underline">
        Forgot password?
      </a>
      <FormError message={state?.error} />
      <SubmitButton className="btn-primary h-12 w-full text-base font-bold uppercase tracking-wide">Login</SubmitButton>
    </form>
  );
}

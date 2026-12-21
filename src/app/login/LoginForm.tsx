'use client';

import { useActionState } from 'react';
import { LockKeyhole, Mail } from 'lucide-react';
import { login } from '@/app/actions/auth';
import { FormError, SubmitButton } from '@/components/forms';
import { ClientInfoField } from '@/components/ClientInfoField';
import { IconField } from '@/components/IconField';
import { Captcha } from '@/components/Captcha';
import Link from 'next/link';

export function LoginForm() {
  const [state, action] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-4">
      <ClientInfoField />
      <IconField icon={<Mail size={19} />} name="email" type="email" autoComplete="email" required placeholder="Email" aria-label="Email" />
      <IconField icon={<LockKeyhole size={19} />} name="password" type="password" autoComplete="current-password" required placeholder="Password" aria-label="Password" />
      <Link href="/account/forgot" className="inline-block text-sm font-semibold text-brand hover:underline">
        Forgot password?
      </Link>
      <Captcha reset={state} />
      <FormError message={state?.error} />
      <SubmitButton className="btn-primary h-12 w-full text-base font-bold uppercase tracking-wide">Login</SubmitButton>
    </form>
  );
}

'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { MailCheck, Mail } from 'lucide-react';
import { requestReset } from '@/app/actions/auth';
import { FormError, SubmitButton } from '@/components/forms';
import { IconField } from '@/components/IconField';
import { Captcha } from '@/components/Captcha';

export function ForgotForm() {
  const [state, action] = useActionState(requestReset, undefined);
  if (state?.sent)
    return (
      <div className="rise text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-brand"><MailCheck size={26} /></span>
        <p className="mt-4 font-semibold">Check your email</p>
        <p className="mt-1 text-sm text-muted">
          If an account uses this email, a link to choose a new password is on its way (look in Spam too). Student accounts get the link after the
          Al Midrar office approves the request.
        </p>
        <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-brand hover:underline">Back to login</Link>
      </div>
    );
  return (
    <form action={action} className="space-y-4">
      <p className="text-center text-sm text-muted">Write the email of your account. We will send you a link to choose a new password.</p>
      <IconField icon={<Mail size={19} />} name="email" type="email" autoComplete="email" required placeholder="Email" aria-label="Email" />
      <Captcha reset={state} />
      <FormError message={state?.error} />
      <SubmitButton className="btn-primary h-12 w-full text-base font-bold uppercase tracking-wide">Send link</SubmitButton>
      <p className="text-center text-sm"><Link href="/login" className="font-semibold text-brand hover:underline">Back to login</Link></p>
    </form>
  );
}

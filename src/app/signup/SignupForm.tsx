'use client';

import { PHONE_INPUT } from '@/lib/phone';
import { useKeepForm } from '@/components/useKeepForm';
import { PhoneNote, usePhoneCheck } from '@/components/usePhoneCheck';
import { LockKeyhole, Mail, Phone, UserRound } from 'lucide-react';
import { signup } from '@/app/actions/auth';
import { FormError } from '@/components/forms';
import { IconField } from '@/components/IconField';

export function SignupForm() {
  const { state, onSubmit, pending } = useKeepForm(signup);
  const phone = usePhoneCheck(state);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <IconField icon={<UserRound size={19} />} name="name" autoComplete="name" required maxLength={100} placeholder="Full name" aria-label="Full name" />
      <IconField icon={<Mail size={19} />} name="email" type="email" autoComplete="email" required placeholder="Email" aria-label="Email" />
      <IconField icon={<Phone size={19} />} name="phone" autoComplete="tel" aria-label="WhatsApp number" {...PHONE_INPUT} placeholder="WhatsApp number (+92 300 1234567)" {...phone.props} />
      <PhoneNote message={phone.message} />
      <IconField icon={<LockKeyhole size={19} />} name="password" type="password" autoComplete="new-password" required placeholder="Password" aria-label="Password" />
      {/* Hidden from people; bots fill it in. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      <FormError message={phone.isPhoneError ? '' : state?.error} />
      <p className="text-center text-xs text-muted">
        By registering you agree to our <a href="/terms" target="_blank" className="font-semibold text-brand-dark hover:underline">terms &amp; conditions</a>.
      </p>
      <button className="btn-primary h-12 w-full text-base font-bold uppercase tracking-wide" disabled={pending}>{pending ? 'Please wait…' : 'Register'}</button>
      <p className="text-center text-xs text-muted">After you register, Al Midrar adds you to your course once you are enrolled.</p>
    </form>
  );
}

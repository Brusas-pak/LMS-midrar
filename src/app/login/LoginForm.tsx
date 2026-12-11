'use client';

import { useActionState } from 'react';
import { login } from '@/app/actions/auth';
import { FormError, SubmitButton } from '@/components/forms';

export function LoginForm() {
  const [state, action] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
      </div>
      <FormError message={state?.error} />
      <SubmitButton>Sign in</SubmitButton>
    </form>
  );
}

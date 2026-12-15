'use client';

import { useActionState } from 'react';
import { setupFirstAdmin } from '@/app/actions/auth';
import { FormError, SubmitButton } from '@/components/forms';

export function SetupForm({ needsCode }: { needsCode: boolean }) {
  const [state, action] = useActionState(setupFirstAdmin, undefined);
  return (
    <form action={action} className="space-y-4">
      {needsCode && (
        <div>
          <label className="label" htmlFor="code">Setup code (from the server settings)</label>
          <input id="code" name="code" type="password" autoComplete="off" required className="input" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="name">Full name</label>
        <input id="name" name="name" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password (8+ characters, letters and numbers)</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required className="input" />
      </div>
      <FormError message={state?.error} />
      <SubmitButton>Create admin and sign in</SubmitButton>
    </form>
  );
}

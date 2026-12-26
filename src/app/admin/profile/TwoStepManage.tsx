'use client';

import { useActionState, useState } from 'react';
import { manageTwoStep } from '@/app/actions/twoStep';
import { BackupCodes } from '@/components/BackupCodes';
import { FormError, SubmitButton } from '@/components/forms';

const DO = {
  setup: { button: 'Set it up', note: 'Other devices will be signed out.' },
  change: { button: 'Change phone', note: 'The old phone stops working for sign-in, and other devices are signed out.' },
  codes: { button: 'New backup codes', note: 'Your old backup codes stop working.' },
  forget: { button: 'Forget trusted devices', note: 'Every device will be asked for a code at its next sign-in.' },
} as const;
type Intent = keyof typeof DO;

export function TwoStepManage({ on }: { on: boolean }) {
  const [state, action] = useActionState(manageTwoStep, undefined);
  const [pick, setPick] = useState<Intent | null>(null);
  const [seen, setSeen] = useState(state);
  // Close the little form once an answer without an error arrives.
  if (state !== seen) { setSeen(state); if (state?.ok) setPick(null); }
  const list: Intent[] = on ? ['change', 'codes', 'forget'] : ['setup'];
  return (
    <div className="mt-4 space-y-4">
      {!pick && (
        <div className="flex flex-wrap gap-2">
          {list.map((k) => <button key={k} type="button" onClick={() => setPick(k)} className={`${on ? 'btn-ghost border border-line' : 'btn-primary'} min-h-11`}>{DO[k].button}</button>)}
        </div>
      )}
      {pick && (
        <form action={action} className="space-y-4">
          <input type="hidden" name="intent" value={pick} />
          <p className="text-sm"><b>{DO[pick].button}.</b> {DO[pick].note}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="label">Your password</span><input name="password" type="password" autoComplete="current-password" required className="input" /></label>
            {on && <label className="block"><span className="label">App code or backup code</span><input name="code" autoComplete="one-time-code" required maxLength={14} className="input" /></label>}
          </div>
          <FormError message={state?.error} />
          <div className="flex gap-2">
            <SubmitButton className="btn-primary min-h-11">Continue</SubmitButton>
            <button type="button" onClick={() => setPick(null)} className="btn-ghost min-h-11">Cancel</button>
          </div>
        </form>
      )}
      {!pick && state?.ok && <p className="text-sm font-semibold text-emerald-600" role="status">{state.ok}</p>}
      {!pick && state?.codes && <><p className="text-sm text-muted">Save them now. They are shown only once.</p><BackupCodes codes={state.codes} /></>}
    </div>
  );
}

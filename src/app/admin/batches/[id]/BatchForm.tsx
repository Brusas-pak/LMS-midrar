'use client';

import { useActionState } from 'react';
import { updateBatch } from '@/app/actions/courses';
import { FormError, SubmitButton } from '@/components/forms';

const STATUSES = [
  ['draft', 'Draft', 'Being prepared, students cannot see it.'],
  ['published', 'Published', 'Enrolled students can see it.'],
  ['coming_soon', 'Coming soon', 'Shown as coming soon.'],
  ['private', 'Private', 'Hidden from everyone except staff.'],
] as const;

type B = { id: number; title: string; status: string; start_date: string; end_date: string; short_desc: string };

export function BatchForm({ batch, canEdit }: { batch: B; canEdit: boolean }) {
  const [state, action] = useActionState(updateBatch, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={batch.id} />
      <fieldset disabled={!canEdit} className="space-y-3">
        <div>
          <label className="label" htmlFor="title">Title</label>
          <input id="title" name="title" defaultValue={batch.title} required className="input" />
        </div>
        <div>
          <span className="label">Status</span>
          <div className="space-y-1.5">
            {STATUSES.map(([value, label, hint]) => (
              <label key={value} className="flex cursor-pointer items-start gap-2 rounded-xl border border-line p-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft/50">
                <input type="radio" name="status" value={value} defaultChecked={batch.status === value} className="mt-1 accent-[#f48a33]" />
                <span>
                  <span className="font-semibold">{label}</span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label" htmlFor="start_date">Start date</label>
            <input id="start_date" name="start_date" type="date" defaultValue={batch.start_date} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="end_date">End date</label>
            <input id="end_date" name="end_date" type="date" defaultValue={batch.end_date} className="input" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="short_desc">Short description</label>
          <textarea id="short_desc" name="short_desc" rows={3} maxLength={300} defaultValue={batch.short_desc} className="input" />
        </div>
      </fieldset>
      <FormError message={state?.error} />
      {state?.saved && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-700">Saved.</p>}
      {canEdit && <SubmitButton>Save batch</SubmitButton>}
    </form>
  );
}

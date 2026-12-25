'use client';

import { useActionState, useState } from 'react';
import { updateBatch } from '@/app/actions/courses';
import { FormError, SubmitButton } from '@/components/forms';

const STATUSES = [
  ['draft', 'Draft', 'Being prepared, students cannot see it.'],
  ['published', 'Published', 'Enrolled students can see it.'],
  ['coming_soon', 'Coming soon', 'Shown as coming soon.'],
  ['private', 'Private', 'Hidden from everyone except staff.'],
] as const;

type B = {
  id: number; title: string; status: string; start_date: string; end_date: string; short_desc: string;
  price: string; duration: string; sessions: string; delivery: string; in_popup: boolean; in_order: boolean;
};

export function BatchForm({ batch, canEdit }: { batch: B; canEdit: boolean }) {
  const [state, action] = useActionState(updateBatch, undefined);
  const [status, setStatus] = useState(batch.status);
  const [start, setStart] = useState(batch.start_date);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }); // yyyy-mm-dd
  const stale = status === 'coming_soon' && (!start || start <= today);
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
                <input type="radio" name="status" value={value} defaultChecked={batch.status === value} onChange={() => setStatus(value)} className="mt-1 accent-[#f48a33]" />
                <span>
                  <span className="font-semibold">{label}</span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
          {status === 'coming_soon' && (
            <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-xl bg-brand-soft/60 p-2 text-sm">
              <input type="checkbox" name="in_popup" defaultChecked={batch.in_popup} className="mt-1 accent-[#f48a33]" />
              <span>
                <span className="font-semibold">Show in the home page popup</span>
                <span className="block text-xs text-muted">Visitors see it each time they open the home page, and again every 10 minutes. With more than one ticked, the popup slides between them.</span>
              </span>
            </label>
          )}
        </div>
        {stale && (
          <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            {start
              ? 'The start date has passed. Set the new start date so the home page shows the “Classes start in” countdown.'
              : 'Add a start date so the home page shows the “Classes start in” countdown.'}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label" htmlFor="start_date">Start date</label>
            <input id="start_date" name="start_date" type="date" defaultValue={batch.start_date} onChange={(e) => setStart(e.target.value)} className="input" />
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
        <p className="border-t border-line pt-3 text-xs font-semibold text-muted">Shown on the public home page</p>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label" htmlFor="price">Fee</label>
            <input id="price" name="price" maxLength={40} defaultValue={batch.price} placeholder="Rs 15,000" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="duration">Duration</label>
            <input id="duration" name="duration" maxLength={40} defaultValue={batch.duration} placeholder="2 months" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="sessions">Sessions</label>
            <input id="sessions" name="sessions" type="number" min={1} max={1000} defaultValue={batch.sessions} placeholder="8" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="delivery">Classes</label>
            <select id="delivery" name="delivery" defaultValue={batch.delivery} className="input">
              <option value="live">Live</option>
              <option value="recorded">Recorded</option>
            </select>
          </div>
        </div>
        <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl bg-paper p-3 text-sm">
          <input type="checkbox" name="in_order" defaultChecked={batch.in_order} className="mt-1 accent-[#f48a33]" />
          <span>
            <span className="font-semibold">Watch recordings in order</span>
            <span className="block text-xs text-muted">
              In each subject, a student opens the next recording only after watching 90% of the one before it (skipping or fast-forwarding does not count). Recordings already watched stay open.
            </span>
          </span>
        </label>
      </fieldset>
      <FormError message={state?.error} />
      {state?.saved && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-700">Saved.{state.moved ? ` ${state.moved} ${state.moved === 1 ? 'student now has' : 'students now have'} access until the new end date.` : ''}</p>}
      {canEdit && <SubmitButton>Save batch</SubmitButton>}
    </form>
  );
}

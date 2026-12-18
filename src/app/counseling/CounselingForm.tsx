'use client';

import { CheckCircle2 } from 'lucide-react';
import { PHONE_INPUT } from '@/lib/phone';
import { COUNSELING_TYPES } from '@/lib/counseling';
import { useKeepForm } from '@/components/useKeepForm';
import { PhoneNote, usePhoneCheck } from '@/components/usePhoneCheck';
import { FormError } from '@/components/forms';
import { requestCounseling } from '@/app/actions/instructors';

export function CounselingForm({ counsellors }: { counsellors: { id: number; name: string }[] }) {
  const { state, onSubmit, pending } = useKeepForm(requestCounseling);
  const phone = usePhoneCheck(state);
  if (state?.ok)
    return (
      <div className="grid place-items-center py-10 text-center">
        <CheckCircle2 size={44} className="text-emerald-600" />
        <p className="mt-3 text-lg font-bold tracking-tight">Request received</p>
        <p className="mt-1 max-w-sm text-sm text-muted">We will confirm your time on WhatsApp during working hours. Everything you shared stays private.</p>
      </div>
    );
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="c-name">Name</label>
          <input id="c-name" name="name" className="input" required maxLength={80} autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="c-phone">WhatsApp number</label>
          <input id="c-phone" name="phone" className="input" autoComplete="tel" {...PHONE_INPUT} {...phone.props} />
          <PhoneNote message={phone.message} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="c-email">Email (optional)</label>
        <input id="c-email" name="email" type="email" className="input" maxLength={120} autoComplete="email" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="c-kind">Counseling type</label>
          <select id="c-kind" name="kind" className="input" required defaultValue="">
            <option value="" disabled>Choose…</option>
            {COUNSELING_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="c-who">Counsellor</label>
          <select id="c-who" name="counsellor" className="input" defaultValue="">
            <option value="">No preference</option>
            {counsellors.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <fieldset>
          <legend className="label">Session</legend>
          <div className="flex gap-2">
            {[
              ['online', 'Online'],
              ['in_person', 'In person'],
            ].map(([v, l]) => (
              <label key={v} className="flex flex-1 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                <input type="radio" name="mode" value={v} defaultChecked={v === 'online'} className="accent-[#f48a33]" /> {l}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor="c-when">Preferred day and time</label>
          <input id="c-when" name="preferred" className="input" maxLength={120} placeholder="e.g. Saturday evening" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="c-msg">Anything you want us to know (optional)</label>
        <textarea id="c-msg" name="message" className="input min-h-24" maxLength={1500} />
      </div>
      {/* Hidden from people; bots fill it in. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      <FormError message={phone.isPhoneError ? '' : state?.error} />
      <button className="btn-primary h-12 w-full text-base font-bold" disabled={pending}>{pending ? 'Sending…' : 'Request an appointment'}</button>
      <p className="text-center text-xs text-muted">No payment needed. We use your details only to arrange the session.</p>
    </form>
  );
}

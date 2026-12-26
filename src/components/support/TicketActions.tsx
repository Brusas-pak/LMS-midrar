'use client';

import { useRef, useTransition, useState } from 'react';
import { useKeepForm } from '@/components/useKeepForm';
import { Send } from 'lucide-react';
import { createTicket, replyTicket, setTicketStatus } from '@/app/actions/tickets';
import { FormError, SubmitButton } from '@/components/forms';

export function ReplyBox({ id }: { id: number }) {
  const ref = useRef<HTMLFormElement>(null);
  const { state, onSubmit } = useKeepForm(async (p: Awaited<ReturnType<typeof replyTicket>>, f: FormData) => {
    const r = await replyTicket(p, f);
    if (!r?.error) ref.current?.reset();
    return r;
  });
  return (
    <form ref={ref} onSubmit={onSubmit} className="reply-box card mt-6 space-y-3 p-4">
      <input type="hidden" name="id" value={id} />
      <textarea name="body" required rows={4} maxLength={4000} dir="auto" aria-label="Your reply" placeholder="Write your reply…" className="input min-h-28" />
      <FormError message={state?.error} />
      <div className="flex justify-end">
        <SubmitButton className="btn-primary"><Send size={15} /> <span>Send reply</span></SubmitButton>
      </div>
    </form>
  );
}

export function StatusButton({ id, to }: { id: number; to: 'open' | 'closed' }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (to === 'closed' && !confirm('Close this ticket?')) return;
          start(async () => setError((await setTicketStatus(id, to))?.error ?? ''));
        }}
        className={to === 'closed' ? 'btn-ghost w-full border border-line' : 'btn-primary w-full'}
      >
        {pending ? 'Please wait…' : to === 'closed' ? 'Close ticket' : 'Reopen ticket'}
      </button>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </>
  );
}

export function NewTicketForm() {
  const { state, onSubmit } = useKeepForm(createTicket);
  return (
    <form onSubmit={onSubmit} className="card space-y-4 p-6">
      <div>
        <span className="label">What is it about?</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {[['academic', 'Academic and content', 'Classes, recordings, notes, exams'], ['technical', 'Technical', 'Login, video not playing, errors'], ['billing', 'Billing', 'Fees, invoices, extensions']].map(([v, t, d], i) => (
            <label key={v} className="cursor-pointer rounded-xl border border-line p-3 transition has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
              <input type="radio" name="service" value={v} defaultChecked={i === 0} className="sr-only" />
              <span className="block text-sm font-semibold">{t}</span>
              <span className="block text-xs text-muted">{d}</span>
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="subject">Subject</label>
        <input id="subject" name="subject" required minLength={3} maxLength={150} className="input" placeholder="e.g. Session #12 recording does not play" />
      </div>
      <div>
        <label className="label" htmlFor="body">Describe the problem</label>
        <textarea id="body" name="body" required rows={6} maxLength={4000} dir="auto" className="input" placeholder="Which course and batch, what you did, what happened…" />
      </div>
      <FormError message={state?.error} />
      <SubmitButton className="btn-primary w-full sm:w-auto">Open ticket</SubmitButton>
    </form>
  );
}

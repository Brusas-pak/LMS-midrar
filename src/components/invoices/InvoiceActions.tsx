'use client';

import { useRef, useState, useTransition } from 'react';
import { useKeepForm } from '@/components/useKeepForm';
import { Printer } from 'lucide-react';
import { printPage } from '@/lib/appNative';
import { cancelInvoice, createInvoice, recordPayment, voidPayment } from '@/app/actions/invoices';
import { FormError, SubmitButton } from '@/components/forms';

export function PrintButton() {
  return (
    <button type="button" onClick={() => printPage()} className="btn-ghost border border-line">
      <Printer size={16} /> Print / save PDF
    </button>
  );
}

export function NewInvoiceForm({ batches, today }: { batches: { id: number; label: string }[]; today: string }) {
  const { state, onSubmit } = useKeepForm(createInvoice);
  return (
    <form onSubmit={onSubmit} className="card space-y-3 p-5">
      <p className="font-bold tracking-tight">New invoice</p>
      <label className="block"><span className="label">Student email or ID</span><input name="student" required className="input" placeholder="student@email.com" /></label>
      <label className="block"><span className="label">For</span><input name="title" required maxLength={150} className="input" placeholder="e.g. Course fee, Semester II" /></label>
      <label className="block">
        <span className="label">Batch (optional)</span>
        <select name="batch_id" className="input" defaultValue="">
          <option value="">—</option>
          {batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-[1fr_96px] gap-2">
        <label className="block"><span className="label">Amount</span><input name="amount" required inputMode="decimal" className="input" placeholder="7500" /></label>
        <label className="block"><span className="label">Currency</span><select name="currency" className="input"><option>PKR</option><option>USD</option></select></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><span className="label">Invoice date</span><input name="invoice_date" type="date" defaultValue={today} className="input" /></label>
        <label className="block"><span className="label">Due date</span><input name="due_date" type="date" className="input" /></label>
      </div>
      <label className="block"><span className="label">Note for the student (optional)</span><textarea name="note" rows={2} maxLength={1000} className="input" /></label>
      <FormError message={state?.error} />
      <SubmitButton className="btn-primary w-full">Create invoice</SubmitButton>
    </form>
  );
}

export function PaymentForm({ invoiceId, balance, today }: { invoiceId: number; balance: number; today: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const { state, onSubmit } = useKeepForm(async (p: Awaited<ReturnType<typeof recordPayment>>, f: FormData) => {
    const r = await recordPayment(p, f);
    if (r?.ok) ref.current?.reset();
    return r;
  });
  return (
    <form ref={ref} onSubmit={onSubmit} className="card space-y-3 p-5">
      <p className="font-bold tracking-tight">Record a payment</p>
      <input type="hidden" name="invoice_id" value={invoiceId} />
      <label className="block"><span className="label">Amount</span><input name="amount" required inputMode="decimal" defaultValue={balance > 0 ? String(balance) : ''} className="input" /></label>
      <label className="block">
        <span className="label">Paid by</span>
        <select name="method" className="input" defaultValue="bank">
          <option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option>
        </select>
      </label>
      <label className="block"><span className="label">Reference (transaction ID, receipt no.)</span><input name="reference" maxLength={120} className="input" /></label>
      <label className="block"><span className="label">Paid on</span><input name="paid_on" type="date" defaultValue={today} max={today} className="input" /></label>
      <FormError message={state?.error} />
      {state?.ok && <p className="text-sm font-semibold text-emerald-600">{state.ok}</p>}
      <SubmitButton className="btn-primary w-full">Save payment</SubmitButton>
    </form>
  );
}

/** Asks for a reason, then voids a payment or cancels the invoice. */
export function ReasonButton({ kind, id, label }: { kind: 'void' | 'cancel'; id: number; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  return (
    <span>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          const why = prompt(kind === 'void' ? 'Why is this payment wrong?' : 'Why is this invoice cancelled?');
          if (!why) return;
          start(async () => setError(((kind === 'void' ? await voidPayment(id, why) : await cancelInvoice(id, why))?.error) ?? ''));
        }}
        className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-50"
      >
        {pending ? 'Please wait…' : label}
      </button>
      {error && <span className="ml-2 text-xs text-red-600">{error}</span>}
    </span>
  );
}

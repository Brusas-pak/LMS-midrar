'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { money } from '@/lib/invoices';
import { notifyOnce } from '@/lib/push';
import { tellStudents } from '@/lib/studentUpdates';

export type InvoiceState = { error?: string; ok?: string } | undefined;

/** Money as typed: positive, at most 2 decimals, at most 10 million. */
function amountOf(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? '').replace(/,/g, '').trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= 10_000_000 ? n : null;
}
const dateOf = (v: FormDataEntryValue | null) => {
  const s = String(v ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};
const refresh = (id?: number) => {
  revalidatePath('/admin/invoices');
  if (id) revalidatePath(`/admin/invoices/${id}`);
  revalidatePath('/dashboard/invoices', 'layout');
};

/** Tells the invoice's student what changed, with what is left to pay now. */
async function tellInvoice(id: number, title: string, words: (i: { title: string; currency: string; left: number }) => string) {
  const i = await queryOne<{ user_id: string; title: string; currency: string; left: string; batch_id: string | null }>(
    `SELECT user_id, title, currency, batch_id, amount - coalesce((SELECT sum(amount) FROM payments WHERE invoice_id = i.id AND NOT voided), 0) AS left FROM invoices i WHERE id = $1`,
    [id]
  );
  if (i) await tellStudents([Number(i.user_id)], { about: `invoice-${id}`, cat: 'fees', title, body: words({ title: i.title, currency: i.currency, left: Number(i.left) }), url: `/dashboard/invoices/${id}`, batchId: i.batch_id ? Number(i.batch_id) : null });
}

export async function createInvoice(_prev: InvoiceState, form: FormData): Promise<InvoiceState> {
  const admin = await requireUser('admin');
  const who = String(form.get('student') || '').trim().toLowerCase();
  const student = await queryOne<{ id: string }>(
    `SELECT id FROM users WHERE role = 'student' AND (lower(email) = $1 OR id::text = $1)`,
    [who]
  );
  if (!student) return { error: 'No student with this email or ID.' };
  const title = String(form.get('title') || '').trim().replace(/\s+/g, ' ').slice(0, 150);
  if (title.length < 2) return { error: 'Write what the invoice is for.' };
  const amount = amountOf(form.get('amount'));
  if (!amount) return { error: 'Amount must be a number above 0 (up to 2 decimals).' };
  const currency = form.get('currency') === 'USD' ? 'USD' : 'PKR';
  const date = dateOf(form.get('invoice_date')) ?? new Date().toISOString().slice(0, 10);
  const due = dateOf(form.get('due_date'));
  if (due && due < date) return { error: 'The due date is before the invoice date.' };
  const batchRaw = Number(form.get('batch_id') || 0);
  const batch = batchRaw ? await queryOne<{ id: string }>('SELECT id FROM batches WHERE id = $1 AND NOT archived', [batchRaw]) : null;
  if (batchRaw && !batch) return { error: 'That batch was not found.' };
  const note = String(form.get('note') || '').trim().slice(0, 1000);
  const row = await queryOne<{ id: string }>(
    `INSERT INTO invoices (user_id, batch_id, title, amount, currency, invoice_date, due_date, note, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [Number(student.id), batch ? Number(batch.id) : null, title, amount, currency, date, due, note, admin.id]
  );
  const id = Number(row!.id);
  await audit(admin.id, 'create', 'invoice', id, { amount, currency, student: Number(student.id) });
  // The dashboard has its own "Payment due"; the key is the one the background reminder uses, so it never comes twice.
  await notifyOnce([Number(student.id)], `fee-${id}-${due && due < new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10) ? 'late' : 'due'}`, { title: 'New invoice', body: `${title} · ${money(amount, currency)}`, url: `/dashboard/invoices/${id}`, tag: `invoice-${id}` }, true);
  refresh(id);
  redirect(`/admin/invoices/${id}`);
}

export async function recordPayment(_prev: InvoiceState, form: FormData): Promise<InvoiceState> {
  const admin = await requireUser('admin');
  const id = Number(form.get('invoice_id'));
  const inv = await queryOne<{ cancelled: boolean }>('SELECT cancelled FROM invoices WHERE id = $1', [id]);
  if (!inv) return { error: 'Invoice not found.' };
  if (inv.cancelled) return { error: 'This invoice is cancelled.' };
  const amount = amountOf(form.get('amount'));
  if (!amount) return { error: 'Amount must be a number above 0 (up to 2 decimals).' };
  const method = String(form.get('method') || '');
  if (!['bank', 'cash', 'card', 'other'].includes(method)) return { error: 'Choose how it was paid.' };
  const paidOn = dateOf(form.get('paid_on')) ?? new Date().toISOString().slice(0, 10);
  if (paidOn > new Date(Date.now() + 86400000).toISOString().slice(0, 10)) return { error: 'The payment date is in the future.' };
  const reference = String(form.get('reference') || '').trim().slice(0, 120);
  const p = await queryOne<{ id: string }>(
    'INSERT INTO payments (invoice_id, amount, method, reference, paid_on, recorded_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [id, amount, method, reference, paidOn, admin.id]
  );
  await audit(admin.id, 'record_payment', 'invoice', id, { payment: Number(p!.id), amount, method });
  await tellInvoice(id, 'Payment received', (i) => `${money(amount, i.currency)} for ${i.title}. ${i.left > 0 ? `${money(i.left, i.currency)} left.` : 'Fully paid.'}`);
  refresh(id);
  return { ok: 'Payment recorded.' };
}

/** A wrong payment is voided with a reason, never deleted. */
export async function voidPayment(paymentId: number, reason: string): Promise<InvoiceState> {
  const admin = await requireUser('admin');
  const why = reason.trim().slice(0, 300);
  if (why.length < 3) return { error: 'Write why this payment is wrong.' };
  const p = await queryOne<{ invoice_id: string }>(
    `UPDATE payments SET voided = true, void_reason = $2 WHERE id = $1 AND NOT voided RETURNING invoice_id`,
    [paymentId, why]
  );
  if (!p) return { error: 'Payment not found or already voided.' };
  await audit(admin.id, 'void_payment', 'invoice', Number(p.invoice_id), { payment: paymentId, reason: why });
  await tellInvoice(Number(p.invoice_id), 'Payment entry corrected', (i) => `${i.title} · ${i.left > 0 ? `${money(i.left, i.currency)} left to pay.` : 'Fully paid.'}`);
  refresh(Number(p.invoice_id));
  return undefined;
}

export async function cancelInvoice(id: number, reason: string): Promise<InvoiceState> {
  const admin = await requireUser('admin');
  const why = reason.trim().slice(0, 300);
  if (why.length < 3) return { error: 'Write why the invoice is cancelled.' };
  const paid = await queryOne<{ n: string }>('SELECT count(*) AS n FROM payments WHERE invoice_id = $1 AND NOT voided', [id]);
  if (Number(paid?.n) > 0) return { error: 'Void its payments first: a paid invoice cannot be cancelled.' };
  const r = await query('UPDATE invoices SET cancelled = true, cancel_reason = $2 WHERE id = $1 AND NOT cancelled RETURNING id', [id, why]);
  if (!r.length) return { error: 'Invoice not found or already cancelled.' };
  await audit(admin.id, 'cancel', 'invoice', id, { reason: why });
  await tellInvoice(id, 'Invoice cancelled', (i) => `${i.title}. Nothing to pay for this invoice.`);
  refresh(id);
  return undefined;
}

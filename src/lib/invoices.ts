import 'server-only';
import { query, queryOne } from '@/lib/db';

export type InvoiceStatus = 'unpaid' | 'partly' | 'paid' | 'over' | 'cancelled';
export const STATUS_LABEL: Record<InvoiceStatus, string> = {
  unpaid: 'Unpaid', partly: 'Partially paid', paid: 'Paid', over: 'Over paid', cancelled: 'Cancelled',
};
export const STATUS_TONE: Record<InvoiceStatus, string> = {
  unpaid: 'bg-red-100 text-red-700', partly: 'bg-amber-100 text-amber-800', paid: 'bg-emerald-100 text-emerald-800',
  over: 'bg-blue-100 text-blue-700', cancelled: 'bg-paper text-muted',
};
export const METHOD_LABEL = { bank: 'Bank transfer', cash: 'Cash', card: 'Card', other: 'Other' } as const;

export const money = (n: number, cur: string) =>
  `${cur === 'USD' ? '$' : 'Rs '}${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const dateText = (d: string | null) =>
  d ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)) : '';

// Status from the payments that count (not voided). Kept in SQL so filters and lists agree.
const STATUS_SQL = `CASE WHEN i.cancelled THEN 'cancelled'
  WHEN coalesce(p.paid, 0) = 0 THEN 'unpaid'
  WHEN p.paid < i.amount THEN 'partly'
  WHEN p.paid = i.amount THEN 'paid' ELSE 'over' END`;
const FROM_SQL = `FROM invoices i JOIN users u ON u.id = i.user_id
  LEFT JOIN batches b ON b.id = i.batch_id LEFT JOIN courses c ON c.id = b.course_id
  LEFT JOIN (SELECT invoice_id, sum(amount) AS paid FROM payments WHERE NOT voided GROUP BY invoice_id) p ON p.invoice_id = i.id`;

export type InvoiceRow = {
  id: number; student: string; email: string; userId: number; title: string; course: string; amount: number; paid: number;
  currency: string; date: string; due: string | null; status: InvoiceStatus;
};

type Raw = { id: string; student: string; email: string; user_id: string; title: string; course: string | null; amount: string; paid: string | null; currency: string; invoice_date: string; due_date: string | null; status: InvoiceStatus };
const toRow = (r: Raw): InvoiceRow => ({
  id: Number(r.id), student: r.student, email: r.email, userId: Number(r.user_id), title: r.title, course: r.course ?? '',
  amount: Number(r.amount), paid: Number(r.paid ?? 0), currency: r.currency, date: r.invoice_date, due: r.due_date, status: r.status,
});
const COLS = `i.id, u.name AS student, u.email, i.user_id, i.title, c.title AS course, i.amount, p.paid, i.currency,
  to_char(i.invoice_date, 'YYYY-MM-DD') AS invoice_date, to_char(i.due_date, 'YYYY-MM-DD') AS due_date, ${STATUS_SQL} AS status`;

/** For staff (userId null) with filters, or one student's own invoices. */
export async function listInvoices(opts: { userId?: number; q?: string; status?: string; from?: string; to?: string }) {
  const status = Object.keys(STATUS_LABEL).includes(opts.status ?? '') ? opts.status! : '';
  const q = (opts.q ?? '').trim().slice(0, 100);
  const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const rows = await query<Raw>(
    `SELECT * FROM (SELECT ${COLS} ${FROM_SQL}
        WHERE ($1::bigint IS NULL OR i.user_id = $1)
          AND ($2 = '' OR u.name ILIKE '%' || $2 || '%' OR u.email ILIKE '%' || $2 || '%' OR u.phone ILIKE '%' || $2 || '%' OR i.id::text = $2)
          AND ($3::date IS NULL OR i.invoice_date >= $3) AND ($4::date IS NULL OR i.invoice_date <= $4)) x
      WHERE ($5 = '' OR x.status = $5)
      ORDER BY x.id DESC LIMIT 300`,
    [opts.userId ?? null, q, day(opts.from), day(opts.to), status]
  );
  return rows.map(toRow);
}

export type InvoiceDetail = InvoiceRow & {
  phone: string; note: string; cancelReason: string; batch: string;
  payments: { id: number; amount: number; method: keyof typeof METHOD_LABEL; reference: string; paidOn: string; voided: boolean; voidReason: string; by: string }[];
};

export async function invoiceDetail(id: number): Promise<InvoiceDetail | null> {
  const r = await queryOne<Raw & { phone: string; note: string; cancel_reason: string; batch: string | null }>(
    `SELECT ${COLS}, u.phone, i.note, i.cancel_reason, b.title AS batch ${FROM_SQL} WHERE i.id = $1`,
    [id]
  );
  if (!r) return null;
  const pays = await query<{ id: string; amount: string; method: keyof typeof METHOD_LABEL; reference: string; paid_on: string; voided: boolean; void_reason: string; by: string | null }>(
    `SELECT p.id, p.amount, p.method, p.reference, to_char(p.paid_on, 'YYYY-MM-DD') AS paid_on, p.voided, p.void_reason, u.name AS by
       FROM payments p LEFT JOIN users u ON u.id = p.recorded_by WHERE p.invoice_id = $1 ORDER BY p.id`,
    [id]
  );
  return {
    ...toRow(r), phone: r.phone, note: r.note, cancelReason: r.cancel_reason, batch: r.batch ?? '',
    payments: pays.map((p) => ({ id: Number(p.id), amount: Number(p.amount), method: p.method, reference: p.reference, paidOn: p.paid_on, voided: p.voided, voidReason: p.void_reason, by: p.by ?? '' })),
  };
}

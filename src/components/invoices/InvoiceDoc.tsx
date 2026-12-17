import Image from 'next/image';
import { INSTITUTE } from '@/lib/institute';
import { METHOD_LABEL, STATUS_LABEL, STATUS_TONE, dateText, money, type InvoiceDetail } from '@/lib/invoices';

/** The invoice as a document. Prints on its own (see .print-area in globals.css). */
export function InvoiceDoc({ inv, showVoided }: { inv: InvoiceDetail; showVoided?: boolean }) {
  const counted = inv.payments.filter((p) => !p.voided);
  const balance = Math.max(0, inv.amount - inv.paid);
  const shownPays = showVoided ? inv.payments : counted;
  return (
    <article className="print-area card relative overflow-hidden">
      <div className="h-2 bg-gradient-to-r from-brand to-[#c2410c]" />
      <div className="p-6 sm:p-9">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-center gap-3">
            <Image className="logo-img" src="/logo.png" alt="" width={64} height={45} style={{ height: 'auto' }} />
            <div>
              <p className="text-lg font-extrabold tracking-tight text-brand">AL MIDRAR INSTITUTE</p>
              <p className="max-w-xs text-xs text-muted">{INSTITUTE.address}</p>
              <p className="text-xs text-muted">{INSTITUTE.phones.join(' · ')} · {INSTITUTE.email}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-3xl font-extrabold tracking-tight">INVOICE</p>
            <p className="font-semibold text-muted">#{inv.id}</p>
            <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-bold uppercase ${STATUS_TONE[inv.status]}`}>{STATUS_LABEL[inv.status]}</span>
          </div>
        </header>

        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Bill to</p>
            <p className="mt-1 font-semibold">{inv.student}</p>
            <p className="text-sm text-muted">{inv.email}</p>
            {inv.phone && <p className="text-sm text-muted">{inv.phone}</p>}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:justify-self-end">
            <dt className="text-muted">Invoice date</dt><dd className="font-semibold">{dateText(inv.date)}</dd>
            {inv.due && (<><dt className="text-muted">Due date</dt><dd className="font-semibold">{dateText(inv.due)}</dd></>)}
            <dt className="text-muted">Currency</dt><dd className="font-semibold">{inv.currency}</dd>
          </dl>
        </div>

        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="border-b-2 border-ink/80 text-left text-xs uppercase tracking-wider text-muted">
              <th className="py-2">Description</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line">
              <td className="py-3">
                <p className="font-semibold">{inv.title}</p>
                {(inv.course || inv.batch) && <p className="text-xs text-muted">{[inv.course, inv.batch].filter(Boolean).join(' · ')}</p>}
              </td>
              <td className="py-3 text-right font-semibold">{money(inv.amount, inv.currency)}</td>
            </tr>
          </tbody>
        </table>

        <div className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm">
          <Line k="Total" v={money(inv.amount, inv.currency)} />
          <Line k="Paid" v={money(inv.paid, inv.currency)} />
          <div className="flex justify-between border-t-2 border-ink/80 pt-2 text-base font-extrabold">
            <span>{inv.paid > inv.amount ? 'Over paid' : 'Balance due'}</span>
            <span className={balance > 0 && inv.status !== 'cancelled' ? 'text-red-600' : ''}>
              {money(inv.paid > inv.amount ? inv.paid - inv.amount : balance, inv.currency)}
            </span>
          </div>
        </div>

        {shownPays.length > 0 && (
          <div className="mt-8">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Payments</p>
            <table className="mt-2 w-full text-sm">
              <tbody className="divide-y divide-line">
                {shownPays.map((p) => (
                  <tr key={p.id} className={p.voided ? 'text-muted line-through' : ''}>
                    <td className="py-2">#{p.id}</td>
                    <td className="py-2">{dateText(p.paidOn)}</td>
                    <td className="py-2">{METHOD_LABEL[p.method]}{p.reference ? ` · ${p.reference}` : ''}</td>
                    <td className="py-2 text-right font-semibold">{money(p.amount, inv.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {inv.status === 'cancelled' && <p className="mt-6 rounded-xl bg-paper px-4 py-3 text-sm">Cancelled{inv.cancelReason ? `: ${inv.cancelReason}` : ''}</p>}
        {inv.note && <p className="mt-6 whitespace-pre-wrap text-sm text-muted">{inv.note}</p>}
        <p className="mt-10 border-t border-line pt-4 text-center text-xs text-muted">
          Thank you for learning with Al Midrar Institute. This invoice was made by the Al Midrar LMS.
        </p>
      </div>
      {inv.status === 'paid' && (
        <span className="pointer-events-none absolute right-10 top-40 rotate-[-14deg] rounded-xl border-4 border-emerald-500/70 px-4 py-1 text-3xl font-black tracking-widest text-emerald-500/70">PAID</span>
      )}
    </article>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">{k}</span>
      <span className="font-semibold">{v}</span>
    </div>
  );
}

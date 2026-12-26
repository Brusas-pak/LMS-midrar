import Link from 'next/link';
import { ChevronRight, ReceiptText } from 'lucide-react';
import { STATUS_LABEL, STATUS_TONE, dateText, money, type InvoiceRow } from '@/lib/invoices';

export function InvoiceTable({ rows, base, staff }: { rows: InvoiceRow[]; base: string; staff?: boolean }) {
  if (!rows.length)
    return (
      <div className="card grid place-items-center p-12 text-center">
        <ReceiptText className="text-muted" />
        <p className="mt-2 font-semibold">No invoices found</p>
      </div>
    );
  return (
    <>
      <div className="app-only card divide-y divide-line overflow-hidden">
        {rows.map((r) => (
          <Link key={r.id} href={`${base}/${r.id}`} className="ap-row">
            <span className="ap-ic bg-emerald-50 text-emerald-700"><ReceiptText size={20} /></span>
            <span className="ap-text"><b dir="auto">{staff ? r.student : r.title}</b><small>{staff && `${r.title} · `}{money(r.amount, r.currency)} · {dateText(r.date)}</small></span>
            <span className={`ap-pill ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
            <ChevronRight size={18} />
          </Link>
        ))}
      </div>
    <div className="site-only card overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-4 py-3">Invoice</th>
            {staff && <th className="px-4 py-3">Student</th>}
            <th className="px-4 py-3">For</th>
            <th className="px-4 py-3 text-right">Amount</th>
            <th className="px-4 py-3 text-right">Paid</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Date</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="group relative transition hover:bg-paper">
              <td className="px-4 py-3 font-semibold"><Link href={`${base}/${r.id}`} className="after:absolute after:inset-0">#{r.id}</Link></td>
              {staff && <td className="px-4 py-3"><p>{r.student}</p><p className="text-xs text-muted">{r.email}</p></td>}
              <td className="px-4 py-3"><p className="font-medium group-hover:text-brand-dark">{r.title}</p>{r.course && <p className="text-xs text-muted">{r.course}</p>}</td>
              <td className="px-4 py-3 text-right font-semibold">{money(r.amount, r.currency)}</td>
              <td className="px-4 py-3 text-right text-muted">{money(r.paid, r.currency)}</td>
              <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span></td>
              <td className="px-4 py-3 text-muted">{dateText(r.date)}{r.due && <span className="block text-xs">Due {dateText(r.due)}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

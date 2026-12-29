import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { STATUS_LABEL, listInvoices } from '@/lib/invoices';
import { InvoiceTable } from '@/components/invoices/InvoiceTable';
import { NewInvoiceForm } from '@/components/invoices/InvoiceActions';

export const metadata = { title: 'Invoices' };

async function Content({ searchParams }: { searchParams: PageProps<'/admin/invoices'>['searchParams'] }) {
  await requireUser('admin');
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
  const [rows, batches] = await Promise.all([
    listInvoices({ q: s('q'), status: s('status'), from: s('from'), to: s('to') }),
    query<{ id: string; course: string; title: string }>(
      `SELECT b.id, c.title AS course, b.title FROM batches b JOIN courses c ON c.id = b.course_id
        WHERE NOT b.archived AND NOT c.archived ORDER BY b.id DESC LIMIT 200`
    ),
  ]);
  const link = (status: string) => {
    const q = new URLSearchParams();
    for (const k of ['q', 'from', 'to']) if (s(k)) q.set(k, s(k));
    if (status) q.set('status', status);
    return `/admin/invoices${q.size ? `?${q}` : ''}`;
  };
  const chip = (on: boolean) =>
    `rounded-full border px-4 py-1.5 text-xs font-bold uppercase tracking-wide transition ${on ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-surface text-muted hover:text-ink'}`;
  const totals = rows.filter((r) => r.status !== 'cancelled').reduce(
    (t, r) => ({ ...t, [r.currency]: { due: (t[r.currency]?.due ?? 0) + Math.max(0, r.amount - r.paid), paid: (t[r.currency]?.paid ?? 0) + r.paid } }),
    {} as Record<string, { due: number; paid: number }>
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
      <div className="min-w-0">
        <form className="card flex flex-wrap items-end gap-3 p-4">
          <label className="min-w-56 flex-1"><span className="label">Student name, email, phone or invoice ID</span><input name="q" defaultValue={s('q')} className="input" /></label>
          <label><span className="label">From</span><input name="from" type="date" defaultValue={s('from')} className="input" /></label>
          <label><span className="label">To</span><input name="to" type="date" defaultValue={s('to')} className="input" /></label>
          {s('status') && <input type="hidden" name="status" value={s('status')} />}
          <button className="btn-primary"><Search size={15} /> Search</button>
        </form>
        <div className="my-4 flex flex-wrap gap-2">
          <Link href={link('')} className={chip(!s('status'))}>All</Link>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <Link key={k} href={link(k)} className={chip(s('status') === k)}>{v}</Link>)}
        </div>
        {Object.keys(totals).length > 0 && (
          <div className="mb-4 flex flex-wrap gap-3 text-sm">
            {Object.entries(totals).map(([cur, t]) => (
              <span key={cur} className="rounded-xl bg-paper px-3 py-2">
                {cur}: <b className="text-emerald-700">{t.paid.toLocaleString('en-US')} received</b> · <b className="text-red-600">{t.due.toLocaleString('en-US')} due</b>
              </span>
            ))}
          </div>
        )}
        <InvoiceTable rows={rows} base="/admin/invoices" staff />
      </div>
      <div>
        <NewInvoiceForm batches={batches.map((b) => ({ id: Number(b.id), label: `${b.course} · ${b.title}` }))} today={new Date().toISOString().slice(0, 10)} />
      </div>
    </div>
  );
}

export default function InvoicesPage(props: PageProps<'/admin/invoices'>) {
  return (
    <div className="mx-auto max-w-[1680px]">
      <h1 className="site-only text-2xl font-bold tracking-tight">Invoices</h1>
      <p className="mb-5 text-sm text-muted">Fees per student. The status follows the payments you record. Invoices are cancelled, never deleted.</p>
      <Suspense fallback={<Skeleton shape="invoices" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

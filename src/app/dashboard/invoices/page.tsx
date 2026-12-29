import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { listInvoices, money } from '@/lib/invoices';
import { StudentShell } from '@/components/StudentShell';
import { InvoiceTable } from '@/components/invoices/InvoiceTable';

export const metadata = { title: 'My invoices' };

async function List() {
  const user = await requireUser('student');
  const rows = await listInvoices({ userId: user.id });
  const due = rows.filter((r) => r.status === 'unpaid' || r.status === 'partly');
  const byCur = due.reduce((t, r) => ({ ...t, [r.currency]: (t[r.currency] ?? 0) + (r.amount - r.paid) }), {} as Record<string, number>);
  return (
    <>
      {due.length > 0 && (
        <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-800">
          You have {due.length} invoice{due.length === 1 ? '' : 's'} to pay: <b>{Object.entries(byCur).map(([c, v]) => money(v, c)).join(' + ')}</b>.
          Open an invoice to see how to pay.
        </div>
      )}
      <InvoiceTable rows={rows} base="/dashboard/invoices" />
    </>
  );
}

export default function MyInvoicesPage() {
  return (
    <StudentShell>
      <h1 className="site-only text-2xl font-bold tracking-tight">My invoices</h1>
      <p className="mb-5 mt-1 text-sm text-muted">Your fees and the payments Al Midrar has received.</p>
      <Suspense fallback={<Skeleton shape="table" />}>
        <List />
      </Suspense>
    </StudentShell>
  );
}

import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft, MessageCircle } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { invoiceDetail, money } from '@/lib/invoices';
import { INSTITUTE } from '@/lib/institute';
import { StudentShell } from '@/components/StudentShell';
import { InvoiceDoc } from '@/components/invoices/InvoiceDoc';
import { PrintButton } from '@/components/invoices/InvoiceActions';

export const metadata = { title: 'Invoice' };

async function Content({ params }: { params: PageProps<'/dashboard/invoices/[id]'>['params'] }) {
  const user = await requireUser('student');
  const id = Number((await params).id);
  const inv = Number.isSafeInteger(id) ? await invoiceDetail(id) : null;
  // Only the student's own invoice; any other id looks the same as a missing one.
  if (!inv || inv.userId !== user.id) return <p className="text-sm text-muted">This invoice could not be found.</p>;
  const balance = inv.amount - inv.paid;
  // Everything the coordinator needs, so nobody has to ask which course it is for.
  const message = [
    'Assalam u alaikum, I want to pay this invoice.',
    '',
    `Invoice: #${inv.id} (${inv.title})`,
    ...(inv.course ? [`Course: ${inv.course}`] : []),
    ...(inv.batch ? [`Batch: ${inv.batch}`] : []),
    `Amount: ${money(balance, inv.currency)}`,
    `Student: ${inv.student}`,
  ];
  const pay = `https://wa.me/${INSTITUTE.whatsapp}?text=${encodeURIComponent(message.join('\n'))}`;
  return (
    <>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Invoice #{inv.id}</h1>
        <div className="flex gap-2">
          {balance > 0 && inv.status !== 'cancelled' && (
            <a href={pay} target="_blank" rel="noopener noreferrer" className="btn-primary"><MessageCircle size={16} /> How to pay</a>
          )}
          <PrintButton />
        </div>
      </div>
      <InvoiceDoc inv={inv} />
    </>
  );
}

export default function MyInvoicePage(props: PageProps<'/dashboard/invoices/[id]'>) {
  return (
    <StudentShell>
      <Link href="/dashboard/invoices" className="site-only no-print mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> My invoices
      </Link>
      <Suspense fallback={<Skeleton shape="paper" />}>
        <Content params={props.params} />
      </Suspense>
    </StudentShell>
  );
}

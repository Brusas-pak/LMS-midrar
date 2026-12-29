import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { invoiceDetail, METHOD_LABEL, dateText, money } from '@/lib/invoices';
import { InvoiceDoc } from '@/components/invoices/InvoiceDoc';
import { PaymentForm, PrintButton, ReasonButton } from '@/components/invoices/InvoiceActions';

export const metadata = { title: 'Invoice' };

async function Content({ params }: { params: PageProps<'/admin/invoices/[id]'>['params'] }) {
  await requireUser('admin');
  const id = Number((await params).id);
  const inv = Number.isSafeInteger(id) ? await invoiceDetail(id) : null;
  if (!inv) return <p className="text-sm text-muted">This invoice could not be found.</p>;
  const open = inv.status !== 'cancelled';
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0">
        <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Invoice #{inv.id}</h1>
          <div className="flex items-center gap-3">
            {open && inv.paid === 0 && <ReasonButton kind="cancel" id={inv.id} label="Cancel invoice" />}
            <PrintButton />
          </div>
        </div>
        <InvoiceDoc inv={inv} showVoided />
      </div>
      <div className="no-print space-y-5">
        {open && <PaymentForm invoiceId={inv.id} balance={Math.max(0, inv.amount - inv.paid)} today={new Date().toISOString().slice(0, 10)} />}
        {inv.payments.length > 0 && (
          <div className="card p-5">
            <p className="font-bold tracking-tight">Payment history</p>
            <ul className="mt-3 space-y-3 text-sm">
              {inv.payments.map((p) => (
                <li key={p.id} className={p.voided ? 'opacity-60' : ''}>
                  <p className="flex justify-between font-semibold"><span>#{p.id} · {money(p.amount, inv.currency)}</span>{!p.voided && <ReasonButton kind="void" id={p.id} label="Void" />}</p>
                  <p className="text-xs text-muted">{METHOD_LABEL[p.method]} · {dateText(p.paidOn)}{p.reference ? ` · ${p.reference}` : ''} · by {p.by}</p>
                  {p.voided && <p className="text-xs text-red-600">Voided: {p.voidReason}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminInvoicePage(props: PageProps<'/admin/invoices/[id]'>) {
  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/admin/invoices" className="site-only no-print mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Invoices
      </Link>
      <Suspense fallback={<Skeleton shape="paper" />}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}

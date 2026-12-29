import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { ticketDetail } from '@/lib/tickets';
import { TicketThread } from '@/components/support/TicketThread';

export const metadata = { title: 'Ticket' };

async function Ticket({ params }: { params: PageProps<'/admin/support/[id]'>['params'] }) {
  const user = await requireUser('admin');
  const id = Number((await params).id);
  const t = Number.isSafeInteger(id) ? await ticketDetail(id, user.id) : null;
  if (!t) return <p className="mt-6 text-sm text-muted">This ticket could not be found.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">#{t.id} · {t.subject}</h1>
      <TicketThread t={t} staff />
    </>
  );
}

export default function AdminTicketPage(props: PageProps<'/admin/support/[id]'>) {
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/admin/support" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Support tickets
      </Link>
      <Suspense fallback={<div className="mt-6"><Skeleton shape="chat" /></div>}>
        <Ticket params={props.params} />
      </Suspense>
    </div>
  );
}

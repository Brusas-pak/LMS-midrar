import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { listTickets } from '@/lib/tickets';
import { TicketTable } from '@/components/support/TicketTable';

export const metadata = { title: 'Support tickets' };

async function List({ searchParams }: { searchParams: PageProps<'/admin/support'>['searchParams'] }) {
  await requireUser('admin');
  const sp = await searchParams;
  const service = typeof sp.service === 'string' ? sp.service : '';
  const status = typeof sp.status === 'string' ? sp.status : 'open';
  return <TicketTable base="/admin/support" rows={await listTickets(null, service, status)} service={service} status={status} staff />;
}

export default function AdminSupportPage(props: PageProps<'/admin/support'>) {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="site-only text-2xl font-bold tracking-tight">Support tickets</h1>
      <p className="mt-1 text-sm text-muted">Questions from students. Open tickets come first, newest reply on top.</p>
      <Suspense fallback={<div className="mt-6"><Skeleton shape="table" /></div>}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { listTickets } from '@/lib/tickets';
import { HelpContact } from '@/components/HelpContact';
import { StudentShell } from '@/components/StudentShell';
import { TicketTable } from '@/components/support/TicketTable';

export const metadata = { title: 'Help center' };

async function List({ searchParams }: { searchParams: PageProps<'/dashboard/support'>['searchParams'] }) {
  const user = await requireUser('student');
  const sp = await searchParams;
  const service = typeof sp.service === 'string' ? sp.service : '';
  const status = typeof sp.status === 'string' ? sp.status : '';
  return <TicketTable base="/dashboard/support" rows={await listTickets(user.id, service, status)} service={service} status={status} />;
}

export default function SupportPage(props: PageProps<'/dashboard/support'>) {
  return (
    <StudentShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="site-only text-2xl font-bold tracking-tight">Help center</h1>
          <p className="mt-1 text-sm text-muted">Ask Al Midrar for help and follow the answer here.</p>
        </div>
        <Link href="/dashboard/support/new" className="btn-primary"><Plus size={16} /> New ticket</Link>
      </div>
      <Suspense fallback={<div className="mt-6"><Skeleton shape="table" /></div>}>
        <List searchParams={props.searchParams} />
      </Suspense>
      <div className="mt-6"><HelpContact message="Assalam u alaikum, I need help with the LMS." /></div>
    </StudentShell>
  );
}

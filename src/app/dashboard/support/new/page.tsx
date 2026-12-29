import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { ChevronLeft } from 'lucide-react';
import { StudentShell } from '@/components/StudentShell';
import { NewTicketForm } from '@/components/support/TicketActions';

export const metadata = { title: 'New ticket' };

async function Form() {
  await requireUser('student');
  return <NewTicketForm />;
}

export default function NewTicketPage() {
  return (
    <StudentShell>
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard/support" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
          <ChevronLeft size={16} /> Help center
        </Link>
        <h1 className="site-only mb-5 text-2xl font-bold tracking-tight">New ticket</h1>
        <Suspense fallback={<Skeleton shape="form" />}>
          <Form />
        </Suspense>
      </div>
    </StudentShell>
  );
}

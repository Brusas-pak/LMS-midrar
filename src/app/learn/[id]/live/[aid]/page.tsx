import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { StudentShell } from '@/components/StudentShell';
import { LiveView } from './LiveView';

export const metadata = { title: 'Live class' };

async function Live({ params }: PageProps<'/learn/[id]/live/[aid]'>) {
  const user = await requireUser();
  const { id, aid } = await params;
  // Staff run classes from the staff panel, so leaving the class brings them back there.
  if (user.role !== 'student') redirect(`/admin/batches/${encodeURIComponent(id)}/live/${encodeURIComponent(aid)}`);
  return <LiveView user={user} batchId={id} activityId={Number(aid)} backHref={`/learn/${id}`} backLabel="Back to course" />;
}

export default function LivePage(props: PageProps<'/learn/[id]/live/[aid]'>) {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="stage" />}>
        <Live {...props} />
      </Suspense>
    </StudentShell>
  );
}

import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch } from '@/lib/access';
import { LiveView } from '@/app/learn/[id]/live/[aid]/LiveView';

export const metadata = { title: 'Live class' };

async function Live({ params }: PageProps<'/admin/batches/[id]/live/[aid]'>) {
  const user = await requireUser('admin', 'trainer');
  const { id, aid } = await params;
  if (!Number.isInteger(Number(id)) || !(await staffCanSeeBatch(user, Number(id)))) notFound();
  return <LiveView user={user} batchId={id} activityId={Number(aid)} backHref={`/admin/batches/${id}`} backLabel="Back to batch" />;
}

export default function StaffLivePage(props: PageProps<'/admin/batches/[id]/live/[aid]'>) {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<Skeleton shape="stage" />}>
        <Live {...props} />
      </Suspense>
    </div>
  );
}

import { Suspense } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { requireUser } from '@/lib/auth';
import { TwoStepCard } from '../TwoStepCard';

export const metadata = { title: 'Two-step sign-in' };

async function Content() {
  const user = await requireUser('admin', 'trainer');
  return <TwoStepCard userId={user.id} />;
}

export default function StaffTwoStepPage() {
  return (
    <div className="mx-auto max-w-xl">
      <Suspense fallback={<Skeleton shape="form" />}>
        <Content />
      </Suspense>
    </div>
  );
}

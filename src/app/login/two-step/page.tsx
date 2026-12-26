import { Suspense } from 'react';
import { AuthTabs } from '@/components/AuthTabs';
import { Skeleton } from '@/components/Skeleton';
import { stepView } from '@/lib/twoStep';
import { TwoStepForm } from './TwoStepForm';

export const metadata = { title: 'Two-step sign-in', robots: { index: false } };

async function Step() {
  return <TwoStepForm view={await stepView()} />;
}

export default function TwoStepPage() {
  return (
    <AuthTabs tab={null} heading="Two-step sign-in">
      <Suspense fallback={<Skeleton />}>
        <Step />
      </Suspense>
    </AuthTabs>
  );
}

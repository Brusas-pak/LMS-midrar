import { Suspense } from 'react';
import { AuthTabs } from '@/components/AuthTabs';
import { Skeleton } from '@/components/Skeleton';
import { TwoStepGuide } from '@/components/TwoStepGuide';
import { stepView } from '@/lib/twoStep';
import { TwoStepForm } from './TwoStepForm';

export const metadata = { title: 'Two-step sign-in', robots: { index: false } };

async function Step() {
  return <TwoStepForm view={await stepView()} />;
}

export default function TwoStepPage() {
  return (
    <AuthTabs tab={null} heading="Two-step sign-in">
      <Suspense fallback={<Skeleton shape="form" />}>
        <Step />
      </Suspense>
      <details className="mt-8 border-t border-line pt-2">
        <summary className="flex min-h-11 cursor-pointer items-center justify-center text-sm font-semibold text-brand-dark">Need help? See every step</summary>
        <div className="mt-2"><TwoStepGuide /></div>
      </details>
    </AuthTabs>
  );
}

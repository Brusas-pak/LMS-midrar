import { Suspense } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { requireUser } from '@/lib/auth';
import { PasswordForm } from '../PasswordForm';

export const metadata = { title: 'Password' };

async function Content() {
  await requireUser('admin', 'trainer');
  return <PasswordForm />;
}

export default function StaffPasswordPage() {
  return (
    <div className="mx-auto max-w-xl">
      <Suspense fallback={<Skeleton shape="form" />}>
        <Content />
      </Suspense>
    </div>
  );
}

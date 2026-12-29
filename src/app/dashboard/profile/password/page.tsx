import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { Skeleton } from '@/components/Skeleton';
import { StudentShell } from '@/components/StudentShell';
import { openRequestOf } from '@/lib/pwRequests';
import { ProfileForms } from '../ProfileForms';

export const metadata = { title: 'Password' };

async function Password() {
  const user = await requireUser('student');
  return (
    <div className="mx-auto max-w-xl">
      <ProfileForms only="password" name="" phone="" city="" country="" asked={!!(await openRequestOf(user.id))} />
    </div>
  );
}

export default function PasswordPage() {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="form" />}>
        <Password />
      </Suspense>
    </StudentShell>
  );
}

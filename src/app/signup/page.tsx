import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser, homeFor } from '@/lib/auth';
import { AuthTabs } from '@/components/AuthTabs';
import { SignupForm } from './SignupForm';

export const metadata = { title: 'Register' };

async function AlreadySignedIn() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));
  return null;
}

export default function SignupPage() {
  return (
    <AuthTabs tab="register" heading="Create your account">
      <SignupForm />
      <Suspense fallback={null}>
        <AlreadySignedIn />
      </Suspense>
    </AuthTabs>
  );
}

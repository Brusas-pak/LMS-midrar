import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser, hasAnyAdmin, homeFor } from '@/lib/auth';
import { AuthShell } from '@/components/AuthShell';
import { LoginForm } from './LoginForm';

export const metadata = { title: 'Sign in' };

async function AlreadySignedIn() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));
  if (!(await hasAnyAdmin())) {
    return (
      <p className="mt-4 text-center text-sm text-muted">
        First time here?{' '}
        <Link href="/setup" className="font-semibold text-brand-dark hover:underline">
          Create the first admin
        </Link>
      </p>
    );
  }
  return null;
}

export default function LoginPage() {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to Al Midrar LMS">
      <LoginForm />
      <Suspense fallback={null}>
        <AlreadySignedIn />
      </Suspense>
    </AuthShell>
  );
}

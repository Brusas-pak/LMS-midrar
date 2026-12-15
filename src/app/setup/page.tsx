import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { hasAnyAdmin } from '@/lib/auth';
import { AuthShell } from '@/components/AuthShell';
import { SetupForm } from './SetupForm';

export const metadata = { title: 'First admin' };

async function Gate() {
  if (await hasAnyAdmin()) redirect('/login');
  return <SetupForm needsCode={Boolean(process.env.SETUP_CODE?.trim() || process.env.VERCEL)} />;
}

export default function SetupPage() {
  return (
    <AuthShell title="Set up Al Midrar LMS" subtitle="Create the first admin account. This page closes after that.">
      <Suspense fallback={<p className="text-sm text-muted">Checking…</p>}>
        <Gate />
      </Suspense>
    </AuthShell>
  );
}

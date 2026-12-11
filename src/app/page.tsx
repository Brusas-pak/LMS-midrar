import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser, hasAnyAdmin, homeFor } from '@/lib/auth';

async function Route() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));
  redirect((await hasAnyAdmin()) ? '/login' : '/setup');
  return null;
}

export default function Home() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Loading…</p>}>
      <Route />
    </Suspense>
  );
}

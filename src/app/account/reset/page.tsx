import { Suspense } from 'react';
import Link from 'next/link';
import { AuthTabs } from '@/components/AuthTabs';
import { ResetForm } from './ResetForm';

export const metadata = { title: 'Choose a new password', referrer: 'no-referrer' };

async function Form({ searchParams }: { searchParams: PageProps<'/account/reset'>['searchParams'] }) {
  const t = (await searchParams).t;
  const token = typeof t === 'string' && /^[\w-]{20,100}$/.test(t) ? t : '';
  if (!token)
    return (
      <p className="text-center text-sm text-muted">
        This link is not complete. <Link href="/account/forgot" className="font-semibold text-brand hover:underline">Ask for a new one</Link>.
      </p>
    );
  return <ResetForm token={token} />;
}

export default function ResetPage(props: PageProps<'/account/reset'>) {
  return (
    <AuthTabs tab="login" heading="Choose a new password">
      <Suspense fallback={null}>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </AuthTabs>
  );
}

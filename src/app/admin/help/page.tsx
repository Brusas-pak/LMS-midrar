import { Suspense } from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { Skeleton } from '@/components/Skeleton';
import { TwoStepGuide } from '@/components/TwoStepGuide';
import { requireUser } from '@/lib/auth';

export const metadata = { title: 'Help' };

async function Content() {
  await requireUser('admin', 'trainer');
  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight"><ShieldCheck size={19} className="text-brand" /> Two-step sign-in</h2>
        <Link href="/admin/profile/two-step" className="btn-primary min-h-11">Open two-step sign-in</Link>
      </div>
      <TwoStepGuide />
    </section>
  );
}

/** Help for staff, on the website and in the phone app. */
export default function StaffHelpPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="site-only mb-5 text-xl font-bold tracking-tight">Help</h1>
      <Suspense fallback={<Skeleton shape="text" />}>
        <Content />
      </Suspense>
    </div>
  );
}

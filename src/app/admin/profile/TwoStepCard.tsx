import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { twoStepState } from '@/lib/twoStep';
import { TwoStepManage } from './TwoStepManage';

/** Profile: is two-step sign-in on, and what the person can do with it. */
export async function TwoStepCard({ userId }: { userId: number }) {
  const s = await twoStepState(userId);
  if (!s.ready && !s.on) return null;
  const since = s.since && new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }).format(new Date(s.since));
  return (
    <section className="card h-fit p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight"><ShieldCheck size={19} className="text-brand" /> Two-step sign-in</h2>
      <p className="mt-2 text-sm text-muted">
        {s.on ? `On since ${since}. ${s.codesLeft} backup code${s.codesLeft === 1 ? '' : 's'} left.` : 'Off. With it on, a stolen password alone cannot open your account: a code from your phone is needed too.'}
      </p>
      <TwoStepManage on={s.on} />
      <Link href="/admin/help" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand-dark hover:underline">How it works, step by step</Link>
    </section>
  );
}

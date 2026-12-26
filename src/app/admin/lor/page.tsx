import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { FileSignature } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { formatClassTime } from '@/lib/live';
import { listLors, lorCounts } from '@/lib/lor';
import { BADGE } from './badge';

export const metadata = { title: 'Letters of Recommendation' };

const TABS = [
  ['open', 'To do'],
  ['viva', 'Viva set'],
  ['disputes', 'Disputes'],
  ['approved', 'Approved'],
  ['rejected', 'Not approved'],
  ['withdrawn', 'Withdrawn'],
  ['all', 'All'],
] as const;


const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' });

async function Content({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireUser('admin');
  const raw = String((await searchParams).show ?? 'open');
  const show = TABS.some(([k]) => k === raw) ? raw : 'open';
  const [rows, counts] = await Promise.all([listLors(show), lorCounts()]);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="site-only flex items-center gap-2 text-xl font-bold tracking-tight"><FileSignature size={20} className="text-brand" /> Letters of Recommendation</h1>
          <p className="text-sm text-muted">{counts.open} open · {counts.disputes} disputes waiting</p>
        </div>
      </div>
      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Filter">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/admin/lor?show=${k}`} aria-current={k === show ? 'page' : undefined}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${k === show ? 'bg-brand text-white' : 'bg-brand/10 text-brand-dark hover:bg-brand/20'}`}>
            {label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="card p-6 text-sm text-muted">Nothing here.</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="p-2.5">Student</th><th className="p-2.5">Course</th><th className="p-2.5">Status</th><th className="p-2.5">Viva</th><th className="p-2.5">Sent</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const [label, tone] = BADGE[r.status];
                return (
                  <tr key={r.id} className="border-b border-line last:border-0 hover:bg-brand/5">
                    <td className="p-2.5">
                      <Link href={`/admin/lor/${r.id}`} className="font-semibold hover:text-brand-dark" dir="auto">{r.name}</Link>
                      <p className="text-xs text-muted">{r.email} · <span className="font-mono">{r.ref}</span></p>
                    </td>
                    <td className="p-2.5">{r.course}<p className="text-xs text-muted">{r.batch} · {r.copy === 'hard' ? 'printed' : 'soft'}</p></td>
                    <td className="p-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
                      {r.disputeOpen && <span className="ml-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">Dispute</span>}
                    </td>
                    <td className="p-2.5 text-xs">{r.status === 'viva' && r.vivaAt ? formatClassTime(r.vivaAt) : '—'}</td>
                    <td className="p-2.5 text-xs text-muted">{day(r.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function AdminLorPage(props: { searchParams: Promise<{ show?: string }> }) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Content {...props} />
    </Suspense>
  );
}

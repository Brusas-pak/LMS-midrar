import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft, UserRound, UserX } from 'lucide-react';
import { Skeleton } from '@/components/Skeleton';
import { requireUser } from '@/lib/auth';
import { listLors, type LorRow } from '@/lib/lor';
import { BADGE } from '../badge';

export const metadata = { title: 'LoR coordinators' };

const SHOWN = 8;

async function Content() {
  await requireUser('admin');
  const rows = (await listLors({ show: 'all' }, 2000)).filter((r) => r.status !== 'withdrawn');
  const groups = new Map<number, { name: string | null; rows: LorRow[] }>();
  for (const r of rows) {
    const g = groups.get(r.handlerId ?? 0) ?? { name: r.handler, rows: [] };
    g.rows.push(r);
    groups.set(r.handlerId ?? 0, g);
  }
  // Nobody's requests come last.
  const list = [...groups].sort(([a, x], [b, y]) => Number(a === 0) - Number(b === 0) || y.rows.length - x.rows.length);
  return (
    <div className="space-y-4">
      <Link href="/admin/lor" className="site-only inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark"><ChevronLeft size={16} /> Letters of Recommendation</Link>
      <h1 className="site-only text-xl font-bold tracking-tight">Coordinators</h1>
      <p className="text-sm text-muted">Who looks after which student. The first admin to set a viva or decide gets the request; you can hand it to someone else on the request itself.</p>
      {!list.length && <p className="card p-6 text-sm text-muted">No requests yet.</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {list.map(([id, g]) => (
          <section key={id} className="card overflow-hidden">
            <div className="flex items-center gap-3 p-4">
              <span className={`ap-ic ${id ? 'bg-brand/10 text-brand-dark' : 'bg-gray-100 text-gray-700'}`}>{id ? <UserRound size={20} /> : <UserX size={20} />}</span>
              <div className="min-w-0 flex-1">
                <h2 className="font-bold tracking-tight">{id ? g.name : 'Not taken yet'}</h2>
                <p className="text-xs text-muted">
                  {(['pending', 'viva', 'approved', 'rejected'] as const).map((s) => [g.rows.filter((r) => r.status === s).length, BADGE[s][0].toLowerCase()] as const).filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' · ')}
                </p>
              </div>
              <span className="text-lg font-bold tabular-nums">{g.rows.length}</span>
            </div>
            <ul className="divide-y divide-line border-t border-line">
              {g.rows.slice(0, SHOWN).map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/lor/${r.id}`} prefetch={false} className="ap-row hover:bg-brand/5">
                    <span className="ap-text"><b dir="auto">{r.name}</b><small>{r.course} · {r.batch}</small></span>
                    <span className={`ap-pill ${BADGE[r.status][1]}`}>{BADGE[r.status][0]}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {g.rows.length > SHOWN && <Link href={`/admin/lor?by=${id}`} className="block border-t border-line p-3 text-center text-sm font-semibold text-brand-dark">See all {g.rows.length}</Link>}
          </section>
        ))}
      </div>
    </div>
  );
}

export default function CoordinatorsPage() {
  return <Suspense fallback={<Skeleton shape="titledStack" />}><Content /></Suspense>;
}

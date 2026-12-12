import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarDays, Lock } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { myBatches, type MyBatch } from '@/lib/access';
import { StudentShell } from '@/components/StudentShell';

export const metadata = { title: 'My Courses' };

const day = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

function BatchCard({ b }: { b: MyBatch }) {
  const open = b.enrollment === 'open' && b.status === 'published';
  const body = (
    <div className={`card flex h-full flex-col p-5 transition ${open ? 'hover:border-brand hover:shadow-sm' : 'opacity-70'}`}>
      <p className="text-xs font-semibold text-muted">{b.course}</p>
      <h2 className="mt-1 text-lg font-bold leading-snug tracking-tight">{b.title}</h2>
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-4 text-xs text-muted">
        {b.status === 'coming_soon' && <span className="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">Coming soon</span>}
        {b.enrollment === 'blocked' && (
          <span className="flex items-center gap-1 font-semibold text-red-700"><Lock size={13} /> Access stopped, contact the office</span>
        )}
        {b.expires_at && (
          <span className="flex items-center gap-1">
            <CalendarDays size={13} /> {b.enrollment === 'expired' ? 'Expired' : 'Expires'} {day(b.expires_at)}
          </span>
        )}
      </div>
    </div>
  );
  return open ? <Link href={`/learn/${b.id}`}>{body}</Link> : body;
}

async function Courses() {
  const user = await requireUser('student');
  const all = await myBatches(user.id);
  const current = all.filter((b) => b.enrollment !== 'expired');
  const expired = all.filter((b) => b.enrollment === 'expired');
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Assalam u alaikum, {user.name}</h1>
      <p className="mt-1 text-sm text-muted">Your courses. Open one to see classes, recordings and notes.</p>

      <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight">My courses ({current.length})</h2>
      {current.length === 0 ? (
        <div className="card p-6 text-sm text-muted">You are not enrolled in a course yet. The office will add you.</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">{current.map((b) => <BatchCard key={b.id} b={b} />)}</div>
      )}

      {expired.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight text-muted">Expired ({expired.length})</h2>
          <div className="grid gap-4 sm:grid-cols-2">{expired.map((b) => <BatchCard key={b.id} b={b} />)}</div>
        </>
      )}
    </>
  );
}

export default function Dashboard() {
  return (
    <StudentShell>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Courses />
      </Suspense>
    </StudentShell>
  );
}

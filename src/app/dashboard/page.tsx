import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarDays, Lock, Video } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { myBatches, type MyBatch } from '@/lib/access';
import { StudentShell } from '@/components/StudentShell';
import { query } from '@/lib/db';
import { formatClassTime, liveState } from '@/lib/live';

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
  const openIds = all.filter((b) => b.enrollment === 'open' && b.status === 'published').map((b) => Number(b.id));
  // Live classes in open courses that have not ended yet (the next 7 days).
  const classes = openIds.length
    ? await query<{ id: string; title: string; batch_id: string; batch: string; start_at: Date | string; duration_min: number }>(
        `SELECT a.id, a.title, s.batch_id, b.title AS batch, l.start_at, l.duration_min
           FROM live_classes l
           JOIN activities a ON a.id = l.activity_id AND NOT a.archived AND a.visible
           JOIN sections x ON x.id = a.section_id AND NOT x.archived
           JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
           JOIN batches b ON b.id = s.batch_id
          WHERE s.batch_id = ANY($1::bigint[])
            AND l.start_at + (l.duration_min + 30) * interval '1 minute' > now()
            AND l.start_at < now() + interval '7 days'
          ORDER BY l.start_at LIMIT 10`,
        [openIds]
      )
    : [];
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Assalam u alaikum, {user.name}</h1>
      <p className="mt-1 text-sm text-muted">Your courses. Open one to see classes, recordings and notes.</p>

      {classes.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight">Live classes</h2>
          <ul className="card divide-y divide-line">
            {classes.map((c) => {
              const open = liveState(c.start_at, c.duration_min) === 'open';
              return (
                <li key={c.id} className="flex items-center gap-3 px-5 py-3">
                  <Video size={18} className="shrink-0 text-blue-600" />
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.title}</span>
                    <span className="text-xs text-muted">{c.batch} · {formatClassTime(c.start_at)}</span>
                  </div>
                  {open ? (
                    <Link href={`/learn/${c.batch_id}/live/${c.id}`} className="btn-primary py-1.5">Join now</Link>
                  ) : (
                    <span className="rounded-full bg-paper px-3 py-1 text-xs text-muted">Upcoming</span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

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

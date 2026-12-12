import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronRight, Lock, PlayCircle, Video } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { myBatches, type MyBatch } from '@/lib/access';
import { StudentShell } from '@/components/StudentShell';
import { BatchCover } from '@/components/BatchCover';
import { query } from '@/lib/db';
import { classStatus, formatClassTime } from '@/lib/live';

export const metadata = { title: 'My Courses' };

const day = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

type Progress = { done: number; total: number };

function BatchCard({ b, progress, index }: { b: MyBatch; progress?: Progress; index: number }) {
  const open = b.enrollment === 'open' && b.status === 'published';
  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const body = (
    <div
      className={`card rise group flex h-full flex-col overflow-hidden transition duration-300 ${
        open ? 'hover:-translate-y-1 hover:border-brand/60 hover:shadow-lg hover:shadow-brand/10' : 'opacity-70 grayscale-[40%]'
      }`}
      style={{ animationDelay: `${120 + index * 70}ms` }}
    >
      <div className="relative h-32 overflow-hidden">
        <BatchCover id={b.id} title={b.course} className="h-full w-full transition duration-500 group-hover:scale-105" />
        {b.status === 'coming_soon' && (
          <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-blue-700">Coming soon</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="text-xs font-semibold text-muted">{b.course}</p>
        <h2 className="mt-1 text-lg font-bold leading-snug tracking-tight">{b.title}</h2>
        {open && progress && progress.total > 0 && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>Recordings watched</span>
              <span className="font-semibold text-ink">
                {progress.done}/{progress.total}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-paper">
              <div className="h-full rounded-full bg-brand transition-all duration-700" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-3 pt-4 text-xs text-muted">
          {b.enrollment === 'blocked' && (
            <span className="flex items-center gap-1 font-semibold text-red-700">
              <Lock size={13} /> Access stopped, contact the office
            </span>
          )}
          {b.expires_at && (
            <span className="flex items-center gap-1">
              <CalendarDays size={13} /> {b.enrollment === 'expired' ? 'Expired' : 'Access until'} {day(b.expires_at)}
            </span>
          )}
          {open && (
            <span className="ml-auto flex items-center gap-0.5 font-semibold text-brand-dark transition-all group-hover:gap-1.5">
              Open <ChevronRight size={14} />
            </span>
          )}
        </div>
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
    ? await query<{
        id: string; title: string; batch_id: string; batch: string; start_at: Date | string; duration_min: number; zoom_meeting_id: string;
      }>(
        `SELECT a.id, a.title, s.batch_id, b.title AS batch, l.start_at, l.duration_min, l.zoom_meeting_id
           FROM live_classes l
           JOIN activities a ON a.id = l.activity_id AND NOT a.archived AND a.visible
           JOIN sections x ON x.id = a.section_id AND NOT x.archived
           JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
           JOIN batches b ON b.id = s.batch_id
          WHERE s.batch_id = ANY($1::bigint[])
            AND l.start_at + (l.duration_min + 240) * interval '1 minute' > now()
            AND l.start_at < now() + interval '7 days'
          ORDER BY l.start_at LIMIT 10`,
        [openIds]
      )
    : [];

  // Recordings watched per course.
  const progressRows = openIds.length
    ? await query<{ batch_id: string; total: string; done: string }>(
        `SELECT s.batch_id, count(*) AS total, count(*) FILTER (WHERE w.completed) AS done
           FROM activities a
           JOIN sections x ON x.id = a.section_id AND NOT x.archived
           JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
           LEFT JOIN watch_progress w ON w.activity_id = a.id AND w.user_id = $2
          WHERE s.batch_id = ANY($1::bigint[]) AND a.kind IN ('video', 'audio') AND a.visible AND NOT a.archived
          GROUP BY s.batch_id`,
        [openIds, user.id]
      )
    : [];
  const progress = new Map(progressRows.map((r) => [String(r.batch_id), { done: Number(r.done), total: Number(r.total) }]));

  const withStatus = await Promise.all(
    classes.map(async (c) => ({ ...c, status: await classStatus(c.start_at, c.duration_min, c.zoom_meeting_id) }))
  );
  const liveNow = withStatus.filter((c) => c.status === 'live' || c.status === 'waiting');
  const upcoming = withStatus.filter((c) => c.status === 'upcoming');
  const firstName = user.name.split(' ')[0];

  return (
    <>
      {/* Greeting */}
      <section className="rise relative overflow-hidden rounded-3xl bg-ink px-6 py-8 text-white sm:px-8">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-brand/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-brand/20 blur-3xl" />
        <p className="text-sm text-white/60">Assalam u alaikum</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">{firstName}</h1>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-white/10 px-3 py-1">
            {current.length} course{current.length === 1 ? '' : 's'}
          </span>
          {liveNow.some((c) => c.status === 'live') && (
            <span className="flex items-center gap-2 rounded-full bg-red-600/90 px-3 py-1 font-semibold">
              <span className="live-dot bg-white" /> {liveNow.filter((c) => c.status === 'live').length} live now
            </span>
          )}
          {upcoming.length > 0 && <span className="rounded-full bg-white/10 px-3 py-1">{upcoming.length} upcoming this week</span>}
        </div>
      </section>

      {/* Live now: the most important thing on the page */}
      {liveNow.map((c, i) => (
        <Link
          key={c.id}
          href={`/learn/${c.batch_id}/live/${c.id}`}
          className={`rise group mt-4 flex items-center gap-4 rounded-2xl border bg-white p-4 transition hover:shadow-md ${
            c.status === 'live' ? 'border-red-200 hover:border-red-400' : 'border-amber-200 hover:border-amber-400'
          }`}
          style={{ animationDelay: `${80 + i * 60}ms` }}
        >
          <span
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${
              c.status === 'live' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'
            }`}
          >
            <Video size={22} />
          </span>
          <div className="min-w-0 flex-1">
            {c.status === 'live' ? (
              <p className="flex items-center gap-2 text-xs font-semibold text-red-600">
                <span className="live-dot" /> LIVE NOW
              </p>
            ) : (
              <p className="text-xs font-semibold text-amber-700">Starting soon · {formatClassTime(c.start_at)}</p>
            )}
            <p className="truncate font-semibold">{c.title}</p>
            <p className="truncate text-xs text-muted">{c.batch}</p>
          </div>
          <span className="btn-primary shrink-0">Join class</span>
        </Link>
      ))}

      {upcoming.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight">Upcoming classes</h2>
          <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {upcoming.map((c, i) => (
              <div key={c.id} className="card rise w-60 shrink-0 snap-start p-4" style={{ animationDelay: `${100 + i * 60}ms` }}>
                <p className="text-xs font-semibold text-brand-dark">{formatClassTime(c.start_at)}</p>
                <p className="mt-1 truncate font-semibold">{c.title}</p>
                <p className="truncate text-xs text-muted">
                  {c.batch} · {c.duration_min} min
                </p>
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight">My courses</h2>
      {current.length === 0 ? (
        <div className="card p-8 text-center">
          <PlayCircle className="mx-auto text-brand" size={32} />
          <p className="mt-2 font-semibold">No courses yet</p>
          <p className="text-sm text-muted">The office will add you to your course.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {current.map((b, i) => (
            <BatchCard key={b.id} b={b} progress={progress.get(String(b.id))} index={i} />
          ))}
        </div>
      )}

      {expired.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight text-muted">Expired</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {expired.map((b, i) => (
              <BatchCard key={b.id} b={b} index={i} />
            ))}
          </div>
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

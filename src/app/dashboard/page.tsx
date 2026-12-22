import { StartsIn } from '@/components/StartsIn';
import { Notices } from '@/components/Notices';
import { LIVE_TODAY } from '@/lib/liveToday';
import { Greeting } from '@/components/Greeting';
import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronRight, HeartHandshake, Lock, PlayCircle, Sparkles, Star, Video } from 'lucide-react';
import { Slider } from '@/components/Slider';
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
      <div className="relative h-36 overflow-hidden">
        <BatchCover id={b.id} title={b.course} coverKey={b.cover_key} className="h-full w-full transition duration-500 group-hover:scale-105" />
        {b.status === 'coming_soon' && (
          <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-blue-700">Coming soon</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs font-semibold text-muted">{b.course}</p>
        <h2 className="mt-0.5 font-bold leading-snug tracking-tight">{b.title}</h2>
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

  // Live classes in open courses, today only (Pakistan time).
  const classes = openIds.length
    ? await query<{
        id: string; title: string; batch_id: string; batch: string; start_at: Date | string; duration_min: number; zoom_meeting_id: string; zoom_account_id: string | null;
      }>(
        `SELECT a.id, a.title, s.batch_id, b.title AS batch, l.start_at, l.duration_min, l.zoom_meeting_id, l.zoom_account_id
           FROM live_classes l
           JOIN activities a ON a.id = l.activity_id AND NOT a.archived AND a.visible
           JOIN sections x ON x.id = a.section_id AND NOT x.archived
           JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
           JOIN batches b ON b.id = s.batch_id
          WHERE s.batch_id = ANY($1::bigint[])
            AND ${LIVE_TODAY}
          ORDER BY l.start_at LIMIT 30`,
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
    classes.map(async (c) => ({ ...c, status: await classStatus(c.start_at, c.duration_min, c.zoom_meeting_id, c.zoom_account_id === null ? null : Number(c.zoom_account_id)) }))
  );
  // Coming soon: every upcoming batch the student is not already in (for cross-selling, as in the prototype).
  const comingSoon = await query<{ id: string; title: string; course: string; start_date: Date | string | null; short_desc: string; cover_key: string | null }>(
    `SELECT b.id, b.title, c.title AS course, b.start_date, b.short_desc, b.cover_key
       FROM batches b JOIN courses c ON c.id = b.course_id AND NOT c.archived
      WHERE b.status = 'coming_soon' AND NOT b.archived
        AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.batch_id = b.id AND e.user_id = $1)
      ORDER BY b.start_date NULLS LAST, b.id DESC LIMIT 12`,
    [user.id]
  );
  const initiatives = await query<{ id: string; title: string; summary: string; image_key: string | null }>(
    `SELECT id, title, summary, image_key FROM initiatives WHERE visible AND NOT archived ORDER BY sort, id LIMIT 12`
  );

  const liveNow = withStatus.filter((c) => c.status === 'live' || c.status === 'waiting');
  const upcoming = withStatus.filter((c) => c.status === 'upcoming');
  const past = withStatus.filter((c) => c.status === 'ended').reverse().slice(0, 5);

  return (
    <>
      {/* Greeting */}
      <Greeting name={user.name}>
          <span className="rounded-full bg-white/20 px-3 py-1">
            {current.length} course{current.length === 1 ? '' : 's'}
          </span>
          {liveNow.some((c) => c.status === 'live') && (
            <span className="flex items-center gap-2 rounded-full bg-red-600/90 px-3 py-1 font-semibold">
              <span className="live-dot bg-white" /> {liveNow.filter((c) => c.status === 'live').length} live now
            </span>
          )}
          {upcoming.length > 0 && <span className="rounded-full bg-white/20 px-3 py-1">{upcoming.length} upcoming today</span>}
      </Greeting>
      <Notices batchIds={openIds} />

      {/* Live now: the most important thing on the page */}
      {liveNow.map((c, i) => (
        <Link
          key={c.id}
          href={`/learn/${c.batch_id}/live/${c.id}`}
          className={`rise group mt-4 flex items-center gap-4 rounded-2xl border bg-surface p-4 transition hover:shadow-md ${
            c.status === 'live' ? 'border-red-400 bg-red-50 ring-1 ring-red-300 hover:border-red-500' : 'border-amber-200 hover:border-amber-400'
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

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_270px] lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
      <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight">My courses</h2>
      {current.length === 0 ? (
        <div className="card p-8 text-center">
          <PlayCircle className="mx-auto text-brand" size={32} />
          <p className="mt-2 font-semibold">No courses yet</p>
          <p className="text-sm text-muted">The office will add you to your course.</p>
        </div>
      ) : (
        <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),17rem))]">
          {current.map((b, i) => (
            <BatchCard key={b.id} b={b} progress={progress.get(String(b.id))} index={i} />
          ))}
        </div>
      )}

      {comingSoon.length > 0 && (
        <Slider title="Coming soon" subtitle="New batches you can join">
          {comingSoon.map((b) => (
            <div key={b.id} className="card group flex w-[min(17rem,80vw)] shrink-0 snap-start flex-col overflow-hidden">
              <div className="relative h-36 overflow-hidden">
                <BatchCover id={b.id} title={b.course} coverKey={b.cover_key} className="h-full w-full transition duration-500 group-hover:scale-105" />
                <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
                  <Sparkles size={12} /> Coming soon
                </span>
              </div>
              <div className="p-4">
                <p className="text-xs font-semibold text-muted">{b.course}</p>
                <p className="mt-0.5 font-bold leading-snug tracking-tight">{b.title}</p>
                {b.short_desc && <p className="mt-1 line-clamp-2 text-xs text-muted">{b.short_desc}</p>}
                {b.start_date && (
                  <p className="mt-3 flex items-center gap-1 text-xs text-muted">
                    <CalendarDays size={13} /> Starts {day(b.start_date)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </Slider>
      )}

      {initiatives.length > 0 && (
        <Slider title="Our welfare initiatives" subtitle="Touching lives through meaningful projects">
          {initiatives.map((w) => (
            <Link key={w.id} href={`/dashboard/initiatives/${w.id}`} className="card group flex w-[min(17rem,80vw)] shrink-0 snap-start flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="relative h-36 overflow-hidden bg-paper">
                {w.image_key ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/img/${w.image_key.replace(/^images\//, '')}`} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                ) : (
                  <div className="grid h-full place-items-center text-brand">
                    <HeartHandshake size={36} />
                  </div>
                )}
              </div>
              <div className="p-4">
                <p className="font-bold tracking-tight">{w.title}</p>
                {w.summary && <p className="mt-1 line-clamp-2 text-xs text-muted">{w.summary}</p>}
                <p className="mt-3 flex items-center gap-0.5 text-xs font-semibold text-brand-dark transition-all group-hover:gap-1.5">
                  View details <ChevronRight size={14} />
                </p>
              </div>
            </Link>
          ))}
        </Slider>
      )}

      {expired.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight text-muted">Expired</h2>
          <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),17rem))]">
            {expired.map((b, i) => (
              <BatchCard key={b.id} b={b} index={i} />
            ))}
          </div>
        </>
      )}
        </div>
        <Reminders live={liveNow} upcoming={upcoming} past={past} />
      </div>
    </>
  );
}

type Ev = { id: string; title: string; batch_id: string; batch: string; start_at: Date | string; duration_min: number; status: string };

function Group({ label, items, empty, kind }: { label: string; items: Ev[]; empty: string; kind: 'now' | 'next' | 'past' }) {
  return (
    <div className="border-t border-line px-4 py-3 first:border-t-0">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">{label}</p>
      {items.length === 0 ? (
        <p className="py-2 text-center text-xs text-muted">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((c) => (
            <li key={c.id} className={`rounded-xl border p-3 ${kind === 'now' ? 'border-red-200 bg-red-50/50' : 'border-line'}`}>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                {kind === 'now' && c.status === 'live' && <span className="live-dot" />}
                <Video size={12} /> Live class · {formatClassTime(c.start_at)}
              </p>
              <p className="mt-0.5 truncate text-sm font-semibold">{c.title}</p>
              <p className="truncate text-xs text-muted">{c.batch}</p>
              {kind === 'next' && <StartsIn at={new Date(c.start_at).toISOString()} />}
              {kind === 'now' && (
                <Link href={`/learn/${c.batch_id}/live/${c.id}`} className="mt-2 flex justify-center rounded-lg bg-emerald-600 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700">
                  Join now
                </Link>
              )}
              {kind === 'past' && (
                <Link href={`/learn/${c.batch_id}?tab=recordings`} className="mt-1 inline-block text-xs font-semibold text-brand-dark hover:underline">
                  Recordings
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Docked reminders panel (as in the prototype): now, upcoming and recent classes in one place. */
function Reminders({ live, upcoming, past }: { live: Ev[]; upcoming: Ev[]; past: Ev[] }) {
  return (
    <aside className="rise h-fit md:sticky md:top-20 md:mt-8" style={{ animationDelay: '150ms' }}>
      <div className="card overflow-hidden">
        <p className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-bold tracking-tight">
          <CalendarDays size={16} className="text-brand" /> Reminders
          {live.length > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] text-white">{live.length}</span>}
        </p>
        <Group label="Current" items={live} empty="No class right now" kind="now" />
        <Group label="Upcoming" items={upcoming} empty="Nothing more today" kind="next" />
        <Group label="Past" items={past} empty="No recent classes" kind="past" />
      </div>
      <Link href="/dashboard/review" className="card mt-4 flex items-center gap-3 p-4 transition hover:border-brand">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"><Star size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold tracking-tight">Share your experience</span>
          <span className="block text-xs text-muted">A few words or a short video about your course.</span>
        </span>
        <ChevronRight size={16} className="text-muted" />
      </Link>
    </aside>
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

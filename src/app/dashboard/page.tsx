import { Skeleton } from '@/components/Skeleton';
import { Notices } from '@/components/Notices';
import { Greeting } from '@/components/Greeting';
import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronRight, HeartHandshake, Lock, PlayCircle, Sparkles, Star, Video } from 'lucide-react';
import { Slider } from '@/components/Slider';
import { requireUser } from '@/lib/auth';
import { myBatches, type MyBatch } from '@/lib/access';
import { closeEndedBatches } from '@/lib/batchClose';
import { InstallAppCard } from '@/components/AppInstall';
import { PushCard } from '@/components/PushCard';
import { StudentShell } from '@/components/StudentShell';
import { BatchCover } from '@/components/BatchCover';
import { query } from '@/lib/db';
import { latestPosts } from '@/lib/blog';
import { formatPrice } from '@/lib/price';
import { formatClassTime } from '@/lib/live';
import { MoreTime } from './MoreTime';
import { studentReminders, waitingCount } from '@/lib/reminders';
import { Reminders } from '@/components/Reminders';

export const metadata = { title: 'My Courses' };

const day = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

type Progress = { done: number; total: number };

function BatchCard({ b, progress, index }: { b: MyBatch; progress?: Progress; index: number }) {
  // 'private' here only means the batch ended and this student was given more time (myBatches).
  const open = b.enrollment === 'open' && b.status !== 'coming_soon';
  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const bar = open && !!progress && progress.total > 0;
  // Cards in a row are equally tall. Without a progress bar the picture takes the spare height, so no empty gap is left.
  const grow = !bar && b.enrollment !== 'expired';
  const body = (
    <div
      className={`batch-card card rise group flex h-full flex-col overflow-hidden transition duration-300 ${
        open ? 'hover:-translate-y-1 hover:border-brand/60 hover:shadow-lg hover:shadow-brand/10' : 'opacity-70 grayscale-[40%]'
      }`}
      style={{ animationDelay: `${120 + index * 70}ms` }}
    >
      <div className={`batch-cover relative overflow-hidden ${grow ? 'batch-cover-grow min-h-36 flex-1' : 'h-36 shrink-0'}`}>
        <BatchCover id={b.id} title={b.course} coverKey={b.cover_key} className="absolute inset-0 h-full w-full transition duration-500 group-hover:scale-105" />
        {b.status === 'coming_soon' && (
          <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-blue-700">Coming soon</span>
        )}
      </div>
      <div className={`batch-body flex flex-col p-4 ${grow ? '' : 'flex-1'}`}>
        <p className="line-clamp-1 text-xs font-semibold text-muted">{b.course}</p>
        <h2 className="mt-0.5 font-bold leading-snug tracking-tight">{b.title}</h2>
        {bar && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>Recordings watched</span>
              <span className="font-semibold text-ink">
                {progress.done}/{progress.total}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-paper">
              <div className="h-full progress-fill rounded-full bg-brand" style={{ '--w': `${pct}%` } as React.CSSProperties} />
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
        {b.enrollment === 'expired' && (
          <div className="mt-3 border-t border-line pt-3">
            <p className="mb-2 text-xs text-muted">This course has ended, so its lessons are closed.</p>
            <MoreTime batchId={Number(b.id)} ask={b.ask} />
          </div>
        )}
      </div>
    </div>
  );
  return open ? <Link href={`/learn/${b.id}`}>{body}</Link> : body;
}

async function Courses({ reminders = false }: { reminders?: boolean }) {
  const user = await requireUser('student');
  await closeEndedBatches();
  const all = await myBatches(user.id);
  const current = all.filter((b) => b.enrollment !== 'expired');
  const expired = all.filter((b) => b.enrollment === 'expired');
  const openIds = all.filter((b) => b.enrollment === 'open' && b.status !== 'coming_soon').map((b) => Number(b.id));

  const reminder = await studentReminders(user.id);
  const { live: liveNow, upcoming } = reminder;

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

  // Coming soon: every upcoming batch the student is not already in (for cross-selling, as in the prototype).
  const comingSoon = await query<JoinBatch>(
    `SELECT b.id, b.title, c.title AS course, b.start_date, b.short_desc, b.cover_key, b.price
       FROM batches b JOIN courses c ON c.id = b.course_id AND NOT c.archived
      WHERE b.status = 'coming_soon' AND NOT b.archived
        AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.batch_id = b.id AND e.user_id = $1)
      ORDER BY b.start_date NULLS LAST, b.id DESC LIMIT 12`,
    [user.id]
  );
  // The other open courses, one card each (newest batch), without the ones this student already has or that are coming soon.
  const more = await query<JoinBatch>(
    `SELECT * FROM (
       SELECT DISTINCT ON (lower(c.title)) b.id, b.title, c.title AS course, b.start_date, b.short_desc, b.cover_key, b.price, q.sort AS qsort, c.sort AS csort
         FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
        WHERE b.status = 'published' AND NOT b.archived AND NOT c.archived AND NOT q.archived
          AND NOT EXISTS (SELECT 1 FROM enrollments e JOIN batches eb ON eb.id = e.batch_id JOIN courses ec ON ec.id = eb.course_id
                           WHERE e.user_id = $1 AND lower(ec.title) = lower(c.title))
          AND NOT EXISTS (SELECT 1 FROM batches sb JOIN courses sc ON sc.id = sb.course_id
                           WHERE sb.status = 'coming_soon' AND NOT sb.archived AND NOT sc.archived AND lower(sc.title) = lower(c.title))
        ORDER BY lower(c.title), b.start_date DESC NULLS LAST, b.id DESC) x
      ORDER BY (price = ''), qsort, csort, id LIMIT 12`,
    [user.id]
  );
  const posts = await latestPosts(6);
  const initiatives = await query<{ id: string; title: string; summary: string; image_key: string | null }>(
    `SELECT id, title, summary, image_key FROM initiatives WHERE visible AND NOT archived ORDER BY sort, id LIMIT 12`
  );

  // The Reminders page (a tab in the phone app): everything, with filters.
  if (reminders) {
    const n = waitingCount(reminder);
    return (
      <div className="mx-auto max-w-3xl">
        <div className="site-only mb-5">
          <h1 className="text-xl font-bold tracking-tight">Reminders</h1>
          <p className="text-sm text-muted">{n ? `${n} for you now` : 'Nothing waiting for you'}</p>
        </div>
        <Notices batchIds={openIds} />
        <Reminders r={reminder} wide />
        <ReviewCard />
      </div>
    );
  }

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

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div className="min-w-0">
      <div className="site-only mt-6 space-y-3 empty:hidden">
        <InstallAppCard />
        <PushCard />
      </div>
      <h2 className="mt-8 mb-3 text-sm font-bold tracking-tight">My courses</h2>
      {current.length === 0 ? (
        <div className="card p-8 text-center">
          <PlayCircle className="mx-auto text-brand" size={32} />
          <p className="mt-2 font-semibold">No courses yet</p>
          <p className="text-sm text-muted">The office will add you to your course.</p>
        </div>
      ) : (
        <div className="batch-grid grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),17rem))]">
          {current.map((b, i) => (
            <BatchCard key={b.id} b={b} progress={progress.get(String(b.id))} index={i} />
          ))}
        </div>
      )}

      {comingSoon.length > 0 && (
        <Slider title="Coming soon" subtitle="New batches you can join">
          {comingSoon.map((b) => <JoinCard key={b.id} b={b} soon />)}
        </Slider>
      )}

      {more.length > 0 && (
        <Slider title="More courses" subtitle="Other courses you can join at Al Midrar">
          {more.map((b) => <JoinCard key={b.id} b={b} />)}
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

      {posts.length > 0 && (
        <>
          <Slider title="From our blog" subtitle="Islamic guidance, history and Arabic lessons">
            {posts.map((p) => (
              <Link key={p.id} href={`/blog/${p.slug}`} className="card group flex w-[min(17rem,80vw)] shrink-0 snap-start flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="h-36 overflow-hidden bg-paper">
                  {p.file ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/blog/${p.id}/${p.file}`} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                  ) : (
                    <BatchCover id={p.id} title="" className="h-full w-full" />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p dir="auto" className="line-clamp-2 font-bold leading-snug tracking-tight">{p.title}</p>
                  <p className="mt-auto flex items-center justify-between pt-3 text-xs text-muted">
                    {p.date}
                    <span className="flex items-center gap-0.5 font-semibold text-brand-dark">Read <ChevronRight size={14} /></span>
                  </p>
                </div>
              </Link>
            ))}
          </Slider>
          <Link href="/blog" className="mt-1 inline-flex min-h-11 items-center gap-0.5 text-sm font-semibold text-brand-dark hover:underline">All blogs <ChevronRight size={15} /></Link>
        </>
      )}

      {expired.length > 0 && (
        <>
          <h2 id="expired" className="mt-8 mb-3 scroll-mt-24 text-sm font-bold tracking-tight text-muted">Expired</h2>
          <div className="batch-grid grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),17rem))]">
            {expired.map((b, i) => (
              <BatchCard key={b.id} b={b} index={i} />
            ))}
          </div>
        </>
      )}
        </div>
        {/* In the phone app this panel is its own tab. */}
        <div className="site-only">
          <div className="lg:sticky lg:top-20 lg:mt-6 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto [scrollbar-width:none]">
            <Reminders r={reminder} />
            <ReviewCard />
          </div>
        </div>
      </div>
    </>
  );
}

type JoinBatch = { id: string; title: string; course: string; start_date: Date | string | null; short_desc: string; cover_key: string | null; price: string };

/** A course the student is not in yet: opens its public page, where they can enroll. */
function JoinCard({ b, soon = false }: { b: JoinBatch; soon?: boolean }) {
  const fee = formatPrice(b.price);
  return (
    <Link href={`/courses/${b.id}`} className="card group flex w-[min(17rem,80vw)] shrink-0 snap-start flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative h-36 overflow-hidden">
        <BatchCover id={b.id} title={b.course} coverKey={b.cover_key} className="h-full w-full transition duration-500 group-hover:scale-105" />
        {soon && (
          <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
            <Sparkles size={12} /> Coming soon
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="font-bold leading-snug tracking-tight">{b.course}</p>
        <p className="mt-0.5 text-xs font-semibold text-muted">{b.title}</p>
        {b.short_desc && <p className="mt-1 line-clamp-2 text-xs text-muted">{b.short_desc}</p>}
        {soon && b.start_date && (
          <p className="mt-3 flex items-center gap-1 text-xs text-muted">
            <CalendarDays size={13} /> Starts {day(b.start_date)}
          </p>
        )}
        <p className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="font-extrabold tracking-tight">{fee}</span>
          <span className="flex items-center gap-0.5 text-xs font-semibold text-brand-dark">View course <ChevronRight size={14} /></span>
        </p>
      </div>
    </Link>
  );
}

function ReviewCard() {
  return (
    <Link href="/dashboard/review" className="card mt-4 flex items-center gap-3 p-4 hover:border-brand">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"><Star size={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold tracking-tight">Share your experience</span>
        <span className="block text-xs text-muted">A few words or a short video about your course.</span>
      </span>
      <ChevronRight size={16} className="text-muted" />
    </Link>
  );
}

async function View({ searchParams }: { searchParams: PageProps<'/dashboard'>['searchParams'] }) {
  const view = (await searchParams).view;
  return <Courses reminders={view === 'reminders'} />;
}

export default function Dashboard(props: PageProps<'/dashboard'>) {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton />}>
        <View searchParams={props.searchParams} />
      </Suspense>
    </StudentShell>
  );
}

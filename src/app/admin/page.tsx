import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { Award, BookOpen, CalendarPlus, Clock3, FileSignature, FileText, GraduationCap, LifeBuoy, PlayCircle, Printer, UserPlus, Video } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { dailyActivity, liveAttendance, overviewNumbers, studentsByCourse } from '@/lib/overview';
import { studentsByCountry } from '@/lib/worldStudents';
import { CountUp } from '@/components/CountUp';
import { KpiBody, PinMap, Ring, type Kpi } from '@/components/DashCharts';
import { ActivityChart } from './ActivityChart';
import { ClassRow, type OverviewClass } from './ClassRow';
import { classStatus, formatClassTime } from '@/lib/live';
import { closeEndedBatches } from '@/lib/batchClose';
import { RecordingsAutoSync } from './RecordingsAutoSync';

export const metadata = { title: 'Overview' };

const ACTION_TEXT: Record<string, string> = {
  create: 'added',
  update: 'changed',
  upload: 'uploaded',
  archive: 'archived',
  enroll: 'enrolled',
  block: 'blocked',
  allow: 'allowed',
  show: 'showed',
  hide: 'hid',
  auto_private: 'made private (course ended)',
};

function ago(d: Date | string) {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

const WAIT = {
  lor: { icon: FileSignature, what: 'LoR', href: (id: string) => `/admin/lor/${id}` },
  print: { icon: Printer, what: 'Certificate', href: (id: string) => `/admin/certificates/requests/${id}` },
  time: { icon: Clock3, what: 'Access', href: () => '/admin/users' },
  signup: { icon: UserPlus, what: 'Sign-up', href: () => '/admin/users' },
  ticket: { icon: LifeBuoy, what: 'Support', href: (id: string) => `/admin/support/${id}` },
} as const;

/** Asks Zoom which classes are on, so it loads by itself and never holds up the numbers. */
async function ClassesCard({ mine }: { mine: number | null }) {
  const classes = await query<{
    id: string; title: string; batch_id: string; batch: string; course: string; start_at: Date | string; duration_min: number; zoom_meeting_id: string; zoom_account_id: string | null; joined: string; enrolled: string;
  }>(
    `SELECT a.id, a.title, s.batch_id, b.title AS batch, co.title AS course, l.start_at, l.duration_min, l.zoom_meeting_id, l.zoom_account_id,
            (SELECT count(DISTINCT t.user_id) FROM live_attendance t WHERE t.activity_id = a.id) AS joined,
            (SELECT count(*) FROM enrollments e WHERE e.batch_id = b.id AND e.status = 'allowed') AS enrolled
       FROM live_classes l
       JOIN activities a ON a.id = l.activity_id AND NOT a.archived
       JOIN sections x ON x.id = a.section_id
       JOIN subjects s ON s.id = x.subject_id
       JOIN batches b ON b.id = s.batch_id AND NOT b.archived
       JOIN courses co ON co.id = b.course_id
      WHERE ($1::bigint IS NULL OR b.id IN (SELECT batch_id FROM batch_trainers WHERE user_id = $1 AND active))
        AND l.start_at + (l.duration_min + 240) * interval '1 minute' > now() AND l.start_at < now() + interval '7 days'
      ORDER BY l.start_at LIMIT 8`,
    [mine]
  );
  const withStatus: OverviewClass[] = await Promise.all(
    classes.map(async (c) => ({
      id: Number(c.id), batchId: Number(c.batch_id), title: c.title, course: c.course, batch: c.batch, when: formatClassTime(c.start_at), minutes: c.duration_min,
      joined: Number(c.joined), enrolled: Number(c.enrolled),
      status: await classStatus(c.start_at, c.duration_min, c.zoom_meeting_id, c.zoom_account_id === null ? null : Number(c.zoom_account_id)),
    }))
  );
  const isAdmin = mine === null;
  return (
    <section className="card min-w-0 overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="font-bold tracking-tight">Live classes this week</h2>
        <span className="text-xs text-muted">Pakistan time</span>
      </div>
      {withStatus.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">No classes this week. {isAdmin ? 'Add them in Daily schedule.' : 'The office adds them.'}</p>
      ) : (
        <ul className="divide-y divide-line">{withStatus.map((c) => <ClassRow key={c.id} c={c} />)}</ul>
      )}
    </section>
  );
}

async function Overview() {
  const user = await requireUser('admin', 'trainer');
  const isAdmin = user.role === 'admin';
  await closeEndedBatches();
  // A trainer sees the numbers and classes of the batches they teach; admins see everything.
  const mine = isAdmin ? null : user.id;
  const [num, live, days, courses, world] = await Promise.all([
    overviewNumbers(mine),
    liveAttendance(mine),
    dailyActivity(mine),
    studentsByCourse(mine),
    isAdmin ? studentsByCountry() : null,
  ]);
  // Requests that wait for staff (admins only): LoR requests and printed certificate copies.
  type Waiting = { kind: 'lor' | 'print' | 'time' | 'signup' | 'ticket'; id: string; name: string; what: string; step: string; at: Date | string };
  const waiting = isAdmin
    ? await query<Waiting>(
        `(SELECT 'lor' AS kind, r.id::text, r.full_name AS name, c.title || ' · ' || b.title AS what,
                 CASE WHEN d.status = 'open' THEN 'Asked to check again' WHEN r.viva_missed_at IS NOT NULL AND r.status = 'viva' THEN 'Viva missed, new time asked' WHEN r.status = 'viva' THEN 'Viva set' ELSE 'New request' END AS step,
                 COALESCE(d.created_at, r.updated_at) AS at
            FROM lor_requests r JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
            LEFT JOIN lor_disputes d ON d.request_id = r.id
           WHERE r.status IN ('pending', 'viva') OR d.status = 'open'
           ORDER BY at LIMIT 8)
         UNION ALL
         (SELECT 'print', q.id::text, q.full_name, t.course_text, CASE WHEN q.status = 'printed' THEN 'Printed, to post' ELSE 'Printed copy asked' END, q.created_at
            FROM certificate_requests q JOIN certificates t ON t.id = q.certificate_id
           WHERE q.status IN ('pending', 'printed')
           ORDER BY q.created_at LIMIT 8)
         UNION ALL
         (SELECT 'time', q.user_id::text, u.name, c.title || ' · ' || b.title, 'Asks for more time', q.created_at
            FROM access_requests q JOIN users u ON u.id = q.user_id JOIN batches b ON b.id = q.batch_id JOIN courses c ON c.id = b.course_id
           WHERE q.status = 'pending' ORDER BY q.created_at LIMIT 8)
         UNION ALL
         (SELECT 'signup', u.id::text, u.name, 'New account', 'Waits for approval', u.created_at
            FROM users u WHERE u.approval = 'pending' AND u.active ORDER BY u.created_at LIMIT 8)
         UNION ALL
         (SELECT 'ticket', t.id::text, u.name, t.subject, 'Waits for an answer', t.last_at
            FROM tickets t JOIN users u ON u.id = t.user_id WHERE t.status = 'open' AND (t.last_by IS NULL OR t.last_by = t.user_id) ORDER BY t.last_at LIMIT 8)
         ORDER BY at`
      )
    : [];
  // The site-wide log is for admins only.
  const recent = isAdmin
    ? await query<{ name: string | null; action: string; entity: string; detail: Record<string, unknown>; at: Date | string }>(
        `SELECT u.name, l.action, l.entity, l.detail, l.at FROM audit_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 8`
      )
    : [];


  const more = live.now !== null && live.before !== null ? live.now - live.before : null;
  const kpis: (Kpi & { href: string })[] = [
    { icon: <GraduationCap size={18} />, label: isAdmin ? 'Active students' : 'Your students', value: num.students, change: `${num.newStudents} new this month`, weeks: num.weeks.students, dark: true, href: isAdmin ? '/admin/users' : '/admin/courses' },
    { icon: <Video size={18} />, label: 'Live attendance', value: live.now ?? 0, suffix: '%', change: live.now === null ? 'No class in the last 30 days' : more === null ? 'Last 30 days' : `${more > 0 ? '+' : ''}${more}% against the 30 days before`, weeks: num.weeks.joined, href: '/admin/results' },
    { icon: <PlayCircle size={18} />, label: 'Recordings watched', value: num.watched, change: `${num.watchedMonth} in the last 30 days`, weeks: num.weeks.watched, href: '/admin/courses' },
    { icon: <Award size={18} />, label: 'Certificates issued', value: num.certs, change: `${num.certsMonth} in the last 30 days`, weeks: num.weeks.certs, href: isAdmin ? '/admin/certificates' : '/admin/results' },
  ];
  const library = [
    { icon: BookOpen, n: num.batches, t: isAdmin ? 'published batches' : 'batches' },
    { icon: Video, n: num.live, t: 'live classes' },
    { icon: PlayCircle, n: num.recordings, t: 'recordings' },
    { icon: FileText, n: num.files, t: 'notes and files' },
  ];
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="mx-auto max-w-[1680px]">
      <RecordingsAutoSync />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Overview</h1>
          <p className="text-sm text-muted">{today}{isAdmin ? (waiting.length ? ` · ${waiting.length} waiting for you` : ' · nothing waiting') : ' · the batches you teach'}</p>
        </div>
        {isAdmin && <Link href="/admin/schedule" className="btn-primary"><CalendarPlus size={16} /> Schedule a class</Link>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className={`card block min-w-0 p-4 hover:-translate-y-0.5 hover:border-brand sm:p-5 ${k.dark ? 'border-transparent! bg-[#1d1b19]! text-white dark:bg-[#232a35]!' : ''}`}>
            <KpiBody k={k} />
          </Link>
        ))}
      </div>

      <ul className="my-4 flex flex-wrap gap-x-7 gap-y-2 px-1 text-sm text-muted">
        {library.map((l) => (
          <li key={l.t} className="flex items-center gap-2"><l.icon size={15} /><b className="text-ink"><CountUp to={l.n} /></b> {l.t}</li>
        ))}
      </ul>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ActivityChart days={days} />
        <section className="card min-w-0 p-5">
          <h2 className="mb-4 font-bold tracking-tight">Students by course</h2>
          <Ring parts={courses} unit="enrolled" />
        </section>
      </div>

      <div className={`mt-4 grid items-start gap-4 ${isAdmin ? 'lg:grid-cols-2 2xl:grid-cols-3' : ''}`}>
        <Suspense fallback={<section className="card grid min-h-40 place-items-center p-5 text-sm text-muted">Checking the classes…</section>}>
          <ClassesCard mine={mine} />
        </Suspense>

        <div className="min-w-0 space-y-4 2xl:contents">
        {isAdmin && (
          <section id="waiting" className="card min-w-0 scroll-mt-24 overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-bold tracking-tight">Waiting for you</h2>
              {waiting.length > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-xs font-bold text-night">{waiting.length}</span>}
            </div>
            {waiting.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted">Nothing waiting. Requests from students show here.</p>
            ) : (
              <ul className="max-h-[27rem] divide-y divide-line overflow-y-auto">
                {waiting.map((w) => {
                  const K = WAIT[w.kind];
                  return (
                    <li key={`${w.kind}${w.id}`}>
                      <Link href={K.href(w.id)} className="tap flex items-center gap-3 px-5 py-3.5 hover:bg-paper">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark"><K.icon size={18} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold" dir="auto">{w.name}</span>
                          <span className="block truncate text-xs text-muted" dir="auto">{K.what} · {w.what}</span>
                        </span>
                        <span className="shrink-0 text-right text-[11px] font-semibold text-amber-800">{w.step}<span className="block font-normal text-muted">{ago(w.at)}</span></span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {world && (
          <section className="card min-w-0 p-5">
            <h2 className="mb-4 font-bold tracking-tight">Where students learn from</h2>
            <PinMap pins={world.pins} />
          </section>
        )}
        </div>
      </div>

      {isAdmin && (
        <details className="card mt-4 overflow-hidden">
          <summary className="cursor-pointer px-5 py-4 font-bold tracking-tight">Recent activity</summary>
          <ul className="divide-y divide-line border-t border-line">
            {recent.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <p className="min-w-0 truncate">
                  <span className="font-semibold">{r.name ?? 'System'}</span> {ACTION_TEXT[r.action] ?? r.action.replace(/[-_]/g, ' ')} {r.entity.replace(/_/g, ' ')}
                  {typeof r.detail?.title === 'string' && <span className="text-muted"> “{r.detail.title}”</span>}
                </p>
                <p className="shrink-0 text-xs text-muted">{ago(r.at)}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export default function AdminHome() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Overview />
    </Suspense>
  );
}

import { Suspense } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronRight, Clock3, FileSignature, FileText, GraduationCap, PlayCircle, Printer, Video } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { query, queryOne } from '@/lib/db';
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

async function Overview() {
  const user = await requireUser('admin', 'trainer');
  const isAdmin = user.role === 'admin';
  await closeEndedBatches();
  // A trainer sees the numbers and classes of the batches they teach; admins see everything.
  const mine = isAdmin ? null : user.id;
  const MY_BATCH = `($1::bigint IS NULL OR b.id IN (SELECT batch_id FROM batch_trainers WHERE user_id = $1 AND active))`;
  const IN_ITEM = `FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
     JOIN batches b ON b.id = s.batch_id WHERE NOT a.archived AND NOT b.archived AND ${MY_BATCH}`;
  const stats = await queryOne<{ students: string; batches: string; recordings: string; files: string }>(
    `SELECT CASE WHEN $1::bigint IS NULL THEN (SELECT count(*) FROM users WHERE role = 'student' AND active)
                 ELSE (SELECT count(DISTINCT e.user_id) FROM enrollments e JOIN batches b ON b.id = e.batch_id
                        WHERE e.status = 'allowed' AND NOT b.archived AND ${MY_BATCH}) END AS students,
            (SELECT count(*) FROM batches b WHERE NOT b.archived AND ($1::bigint IS NOT NULL OR b.status = 'published') AND ${MY_BATCH}) AS batches,
            (SELECT count(*) ${IN_ITEM} AND a.kind IN ('video', 'audio')) AS recordings,
            (SELECT count(*) ${IN_ITEM} AND a.kind IN ('pdf', 'image', 'document')) AS files`,
    [mine]
  );
  const classes = await query<{
    id: string; title: string; batch_id: string; batch: string; course: string; start_at: Date | string; duration_min: number; zoom_meeting_id: string; zoom_account_id: string | null; joined: string;
  }>(
    `SELECT a.id, a.title, s.batch_id, b.title AS batch, co.title AS course, l.start_at, l.duration_min, l.zoom_meeting_id, l.zoom_account_id,
            (SELECT count(DISTINCT t.user_id) FROM live_attendance t WHERE t.activity_id = a.id) AS joined
       FROM live_classes l
       JOIN activities a ON a.id = l.activity_id AND NOT a.archived
       JOIN sections x ON x.id = a.section_id
       JOIN subjects s ON s.id = x.subject_id
       JOIN batches b ON b.id = s.batch_id AND NOT b.archived
       JOIN courses co ON co.id = b.course_id
      WHERE ${MY_BATCH} AND l.start_at + (l.duration_min + 240) * interval '1 minute' > now() AND l.start_at < now() + interval '7 days'
      ORDER BY l.start_at LIMIT 8`,
    [mine]
  );
  const withStatus = await Promise.all(
    classes.map(async (c) => ({ ...c, status: await classStatus(c.start_at, c.duration_min, c.zoom_meeting_id, c.zoom_account_id === null ? null : Number(c.zoom_account_id)) }))
  );
  // Requests that wait for staff (admins only): LoR requests and printed certificate copies.
  type Waiting = { kind: 'lor' | 'print'; id: string; name: string; what: string; step: string; at: Date | string };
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
         ORDER BY at`
      )
    : [];
  // The site-wide log is for admins only.
  const recent = isAdmin
    ? await query<{ name: string | null; action: string; entity: string; detail: Record<string, unknown>; at: Date | string }>(
        `SELECT u.name, l.action, l.entity, l.detail, l.at FROM audit_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 8`
      )
    : [];

  const cards = [
    { label: isAdmin ? 'Active students' : 'Your students', value: stats?.students, icon: GraduationCap, href: isAdmin ? '/admin/users' : '/admin/courses', tone: 'bg-brand-soft text-brand-dark' },
    { label: isAdmin ? 'Published batches' : 'Your batches', value: stats?.batches, icon: BookOpen, href: '/admin/courses', tone: 'bg-blue-50 text-blue-700' },
    { label: 'Recordings', value: stats?.recordings, icon: PlayCircle, href: '/admin/courses', tone: 'bg-red-50 text-red-600' },
    { label: 'Notes & files', value: stats?.files, icon: FileText, href: '/admin/courses', tone: 'bg-emerald-50 text-emerald-700' },
  ];

  return (
    <div className="mx-auto max-w-[1680px]">
      <RecordingsAutoSync />
      <div className="mb-5">
        <h1 className="text-xl font-bold tracking-tight">Overview</h1>
        <p className="text-sm text-muted">{isAdmin ? 'Al Midrar LMS today.' : 'The batches you teach.'}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c, i) => (
          <Link
            key={c.label}
            href={c.href}
            className="card rise group p-5 transition hover:-translate-y-0.5 hover:shadow-md"
            style={{ animationDelay: `${60 + i * 60}ms` }}
          >
            <span className={`grid h-10 w-10 place-items-center rounded-xl ${c.tone}`}>
              <c.icon size={20} />
            </span>
            <p className="mt-4 text-3xl font-bold tracking-tight">{Number(c.value ?? 0)}</p>
            <p className="text-sm text-muted">{c.label}</p>
          </Link>
        ))}
      </div>

      <div className={`mt-6 grid items-start gap-6 ${isAdmin ? 'lg:grid-cols-[minmax(0,1fr)_400px]' : ''}`}>
        <section className="card rise overflow-hidden" style={{ animationDelay: '200ms' }}>
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-bold tracking-tight">Live classes this week</h2>
            <span className="text-xs text-muted">Pakistan time</span>
          </div>
          {withStatus.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No classes scheduled. Add one from a batch section.</p>
          ) : (
            <ul className="divide-y divide-line">
              {withStatus.map((c) => (
                <li key={c.id} className={`flex items-center gap-4 px-5 py-3.5 ${c.status === 'live' ? 'border-l-4 border-red-500 bg-red-50' : ''}`}>
                  <span
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                      c.status === 'live' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'
                    }`}
                  >
                    <Video size={18} />
                  </span>
                  {/* The class name and details open its batch; the button on the right starts the class. */}
                  <Link href={`/admin/batches/${c.batch_id}`} className="group min-w-0 flex-1 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2" title={`Open ${c.course} · ${c.batch}`}>
                    <p className="flex items-center gap-2 truncate text-sm font-semibold group-hover:text-brand-600 group-hover:underline">
                      {c.status === 'live' && <span className="live-dot" />}
                      {c.title}
                      {c.status === 'live' && <span className="rounded-full bg-red-600 px-2 text-[10px] font-bold text-white">LIVE NOW</span>}
                    </p>
                    <p className="truncate text-xs text-muted" title={`${c.course} · ${c.batch}`}>
                      <span className="font-semibold text-ink">{c.course}</span> · {c.batch} · {formatClassTime(c.start_at)} · {c.duration_min} min · {Number(c.joined)} joined
                    </p>
                  </Link>
                  {/* Staff always enter as host: start it, or rejoin after a drop. */}
                  <Link
                    href={`/admin/batches/${c.batch_id}/live/${c.id}`}
                    className={`shrink-0 py-1.5 text-xs ${c.status === 'live' ? 'btn-primary' : 'btn-ghost'}`}
                  >
                    {c.status === 'live' ? 'Rejoin as host' : 'Start as host'}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {isAdmin && (
        <section className="card rise h-fit overflow-hidden" style={{ animationDelay: '230ms' }}>
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-bold tracking-tight">Waiting for you</h2>
            <span className="text-xs text-muted">LoR · printed copies</span>
          </div>
          {waiting.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">Nothing waiting. New LoR requests and printed-copy requests show here.</p>
          ) : (
            <ul className="divide-y divide-line">
              {waiting.map((w) => (
                <li key={`${w.kind}${w.id}`}>
                  <Link
                    href={w.kind === 'lor' ? `/admin/lor/${w.id}` : `/admin/certificates/requests/${w.id}`}
                    className="group flex items-center gap-4 px-5 py-3.5 hover:bg-paper"
                  >
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${w.kind === 'lor' ? 'bg-brand-soft text-brand-dark' : 'bg-violet-50 text-violet-700'}`}>
                      {w.kind === 'lor' ? <FileSignature size={18} /> : <Printer size={18} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold group-hover:underline" dir="auto">{w.name}</span>
                      <span className="block truncate text-xs text-muted" dir="auto">
                        {w.kind === 'lor' ? 'LoR' : 'Certificate'} · {w.what}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                      <Clock3 size={13} /> {w.step} · {ago(w.at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        )}

        {isAdmin && (
        <section className="card rise h-fit overflow-hidden lg:col-start-2 lg:row-start-1 lg:row-span-2" style={{ animationDelay: '260ms' }}>
          <h2 className="border-b border-line px-5 py-4 font-bold tracking-tight">Recent activity</h2>
          <ul className="divide-y divide-line">
            {recent.map((r, i) => (
              <li key={i} className="px-5 py-3 text-sm">
                <p className="truncate">
                  <span className="font-semibold">{r.name ?? 'System'}</span> {ACTION_TEXT[r.action] ?? r.action} {r.entity}
                  {typeof r.detail?.title === 'string' && <span className="text-muted"> “{r.detail.title}”</span>}
                </p>
                <p className="text-xs text-muted">{ago(r.at)}</p>
              </li>
            ))}
          </ul>
          <Link href="/admin/courses" className="flex items-center justify-center gap-1 border-t border-line py-3 text-sm font-semibold text-brand-dark hover:bg-paper">
            Course Management <ChevronRight size={15} />
          </Link>
        </section>
        )}
      </div>
    </div>
  );
}

export default function AdminHome() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
      <Overview />
    </Suspense>
  );
}

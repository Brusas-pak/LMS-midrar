import { Skeleton } from '@/components/Skeleton';
import { AccessDate } from '@/components/AccessDate';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookOpen, CalendarDays, History, MessageCircle, Phone, ReceiptText, UserRound, Video, Wallet } from 'lucide-react';
import { query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { listInvoices, METHOD_LABEL, dateText, money } from '@/lib/invoices';
import { InvoiceTable } from '@/components/invoices/InvoiceTable';
import { ActiveToggle, DeleteUser } from '../UserControls';
import { Devices } from './Devices';
import { TwoStepReset } from './TwoStepReset';
import { twoStepState } from '@/lib/twoStep';
import { EnrollmentAction, EnrollPanel, InfoPanel, PasswordPanel, type Avail } from './ProfileParts';

export const metadata = { title: 'User profile' };

type U = { id: string; name: string; email: string; phone: string; city: string; country: string; role: string; active: boolean; deleted: boolean; super_admin: boolean; mail_hold: boolean; created_at: Date | string; last_in: Date | string | null };

const when = (d: Date | string | null) =>
  d ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }).format(new Date(d)) : '—';
const ROLE_TONE: Record<string, string> = {
  admin: 'bg-night text-white',
  trainer: 'bg-blue-50 text-blue-700',
  student: 'bg-brand-soft text-brand-dark',
};

const TABS = {
  student: [['info', 'User info', UserRound], ['courses', 'Enrolled courses', BookOpen], ['invoices', 'Invoices', ReceiptText], ['payments', 'Payments', Wallet], ['attendance', 'Attendance', Video], ['activity', 'Activity', History]],
  trainer: [['info', 'User info', UserRound], ['teaching', 'Teaches', BookOpen], ['activity', 'Activity', History]],
  admin: [['info', 'User info', UserRound], ['activity', 'Activity', History]],
} as const;

async function Content({ params, searchParams }: PageProps<'/admin/users/[id]'>) {
  const me = await requireUser('admin');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const u = await queryOne<U>(
    `SELECT id, name, email, phone, city, country, role, active, super_admin, deleted_at IS NOT NULL AS deleted, mail_hold, created_at,
            GREATEST((SELECT max(created_at) FROM sessions WHERE user_id = users.id), (SELECT max(at) FROM security_log WHERE user_id = users.id AND kind IN ('login', 'login_new_device'))) AS last_in
       FROM users WHERE id = $1 AND ($2::boolean OR NOT super_admin OR id = $3)`,
    [id, me.superAdmin, me.id]
  );
  // The super admin's profile is visible only to the super admin.
  if (!u) notFound();
  const tabs = TABS[u.role as keyof typeof TABS] ?? TABS.admin;
  const asked = String((await searchParams).tab || 'info');
  const tab = tabs.some(([k]) => k === asked) ? asked : 'info';
  const self = id === me.id;
  const initials = u.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');

  const canDelete = !self && !u.super_admin && (u.role !== 'admin' || me.superAdmin);

  const digits = u.phone.replace(/\D/g, '');
  const reach = digits.length >= 10 && digits.length <= 15;

  return (
    <div className="mx-auto max-w-6xl">
      {/* Phone app: who it is, the two ways to reach them, and the parts of the profile as chips. */}
      <div className="app-only mb-4">
        <section className="card p-5 text-center">
          <span className="mx-auto grid h-[4.25rem] w-[4.25rem] place-items-center rounded-full bg-night text-2xl font-bold text-white">{initials}</span>
          <h1 className="mt-3 text-[1.25rem] font-bold leading-tight tracking-tight" dir="auto">{u.name}</h1>
          <p className="mt-1 text-[13px] text-muted"><span className="capitalize">{u.role}</span> · ID {u.id} · {u.deleted ? 'Deleted' : u.active ? 'Active' : 'Disabled'}</p>
          <p className="text-[13px] text-muted">Last sign-in {when(u.last_in)}</p>
          {reach && (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <a href={`tel:+${digits}`} className="btn-ghost min-h-11 justify-center border border-line"><Phone size={17} /> Call</a>
              <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" className="btn-ghost min-h-11 justify-center border border-line"><MessageCircle size={17} /> WhatsApp</a>
            </div>
          )}
        </section>
        <nav className="ap-chips !mt-3.5" aria-label="Parts of this profile">
          {tabs.map(([k, label]) => (
            <Link key={k} href={`/admin/users/${id}${k === 'info' ? '' : `?tab=${k}`}`} replace scroll={false} aria-current={tab === k ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
      </div>
      {/* Header card */}
      <div className="site-only rise card mb-5 overflow-hidden">
        <div className="h-20 bg-gradient-to-r from-night via-night to-brand/70" />
        <div className="flex flex-wrap items-end gap-4 px-6 pb-5">
          <span className="-mt-10 grid h-20 w-20 shrink-0 place-items-center rounded-2xl border-4 border-surface bg-brand text-2xl font-bold text-white shadow">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-bold tracking-tight">{u.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className={`rounded-full px-2 py-0.5 font-semibold capitalize ${ROLE_TONE[u.role] ?? ''}`}>{u.role}</span>
              <span>ID {u.id}</span>
              <span className="inline-flex items-center gap-1"><CalendarDays size={13} /> Joined {when(u.created_at).split(',')[0]}</span>
              <span>Last sign-in {when(u.last_in)}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {u.deleted ? <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-muted">Deleted</span> : <ActiveToggle id={id} active={u.active} self={self} />}
            {!self && !u.deleted && <PasswordPanel userId={id} />}
              {canDelete && <DeleteUser big id={id} name={u.name} role={u.role} deleted={u.deleted} />}
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto border-t border-line px-4 [scrollbar-width:none]">
          {tabs.map(([k, label, Icon]) => (
            <Link
              key={k}
              href={`/admin/users/${id}${k === 'info' ? '' : `?tab=${k}`}`}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold transition ${
                tab === k ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <Icon size={16} /> {label}
            </Link>
          ))}
        </nav>
      </div>

      {tab === 'info' && (
        <>
          <InfoPanel u={{ id, name: u.name, email: u.email, phone: u.phone, city: u.city, country: u.country, role: u.role }} self={self} />
          {u.mail_hold && (
            <p className="card mt-5 px-4 py-3 text-sm text-muted">
              This account has a made-up email, so nothing is ever emailed to it. Set its password here, and write the real email when you have it.
            </p>
          )}
          <section className="app-only card mt-4 p-5">
            <h2 className="mb-3 font-bold tracking-tight">Account</h2>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {u.deleted ? <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-muted">Deleted</span> : <ActiveToggle id={id} active={u.active} self={self} />}
              {!self && !u.deleted && <PasswordPanel userId={id} />}
              {canDelete && <DeleteUser big id={id} name={u.name} role={u.role} deleted={u.deleted} />}
            </div>
          </section>
          {me.superAdmin && u.role !== 'student' && <TwoStepReset userId={id} on={(await twoStepState(id)).on} self={self} />}
          <Devices userId={id} canSignOut={u.role !== 'admin' || self || me.superAdmin} />
        </>
      )}
      {tab === 'courses' && <Courses id={id} active={u.active} />}
      {tab === 'teaching' && <Teaching id={id} />}
      {tab === 'invoices' && <Invoices id={id} />}
      {tab === 'payments' && <Payments id={id} />}
      {tab === 'attendance' && <Attendance id={id} />}
      {tab === 'activity' && <Activity id={id} />}
    </div>
  );
}

async function Courses({ id, active }: { id: number; active: boolean }) {
  const rows = await query<{
    id: string; batch_id: string; batch: string; course: string; status: string; expires_at: string | null; expired: boolean; batch_end: string | null;
    created_at: Date | string; by: string | null; watched: string; videos: string; lives: string; attended: string; exams: string; taken: string;
  }>(
    `SELECT e.id, b.id AS batch_id, b.title AS batch, c.title AS course, e.status, to_char(e.expires_at, 'YYYY-MM-DD') AS expires_at,
            COALESCE((e.expires_at < CURRENT_DATE OR (b.end_date < CURRENT_DATE AND NOT COALESCE(e.expires_at > b.end_date, false))), false) AS expired, to_char(b.end_date, 'YYYY-MM-DD') AS batch_end, e.created_at, eb.name AS by,
            p.watched, p.videos, p.lives, p.attended, p.exams, p.taken
       FROM enrollments e JOIN batches b ON b.id = e.batch_id JOIN courses c ON c.id = b.course_id
       LEFT JOIN users eb ON eb.id = e.enrolled_by
       -- Progress like the old LMS, from everything in the course: recordings watched, live classes
       -- attended (classes that have started), exams submitted (exams that have opened).
       LEFT JOIN LATERAL (
         SELECT count(*) FILTER (WHERE a.kind IN ('video', 'audio')) AS videos,
                count(*) FILTER (WHERE a.kind IN ('video', 'audio') AND EXISTS (
                  SELECT 1 FROM watch_progress w WHERE w.activity_id = a.id AND w.user_id = e.user_id AND w.completed)) AS watched,
                count(*) FILTER (WHERE a.kind = 'live' AND lc.start_at <= now()) AS lives,
                count(*) FILTER (WHERE a.kind = 'live' AND lc.start_at <= now() AND EXISTS (
                  SELECT 1 FROM live_attendance la WHERE la.activity_id = a.id AND la.user_id = e.user_id)) AS attended,
                count(*) FILTER (WHERE a.kind = 'exam' AND ex.opens_at <= now()) AS exams,
                count(*) FILTER (WHERE a.kind = 'exam' AND ex.opens_at <= now() AND EXISTS (
                  SELECT 1 FROM exam_attempts t WHERE t.activity_id = a.id AND t.user_id = e.user_id AND t.submitted_at IS NOT NULL)) AS taken
           FROM activities a
           JOIN sections x ON x.id = a.section_id AND NOT x.archived
           JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
           LEFT JOIN live_classes lc ON lc.activity_id = a.id
           LEFT JOIN exams ex ON ex.activity_id = a.id
          WHERE s.batch_id = b.id AND a.visible AND NOT a.archived
       ) p ON true
      WHERE e.user_id = $1 ORDER BY e.created_at DESC`,
    [id]
  );
  const enrolledIds = new Set(rows.filter((r) => r.status === 'allowed').map((r) => Number(r.batch_id)));
  const batches = (
    await query<{ id: string; title: string; course: string; status: string; ended: boolean; over: boolean | null }>(
      `SELECT b.id, b.title, c.title AS course, b.status, (b.end_date IS NOT NULL AND b.end_date < CURRENT_DATE) AS ended,
              (e.expires_at < CURRENT_DATE OR (b.end_date < CURRENT_DATE AND NOT COALESCE(e.expires_at > b.end_date, false))) AS over
         FROM batches b JOIN courses c ON c.id = b.course_id
         LEFT JOIN enrollments e ON e.batch_id = b.id AND e.user_id = $1 AND e.status = 'allowed'
        WHERE NOT b.archived ORDER BY b.id DESC LIMIT 500`,
      [id]
    )
  ).map<Avail>((b) => ({ id: Number(b.id), title: b.title, course: b.course, status: b.status, ended: b.ended, enrolled: enrolledIds.has(Number(b.id)), over: !!b.over }));

  // The average of the parts this course has (a course without exams is not held back by them).
  const progressOf = (r: (typeof rows)[number]) => {
    const parts = [
      { done: Number(r.watched), total: Number(r.videos), label: 'recordings' },
      { done: Number(r.attended), total: Number(r.lives), label: 'live' },
      { done: Number(r.taken), total: Number(r.exams), label: 'exams' },
    ].filter((x) => x.total > 0);
    return { parts, pct: parts.length ? Math.round((parts.reduce((t, x) => t + Math.min(1, x.done / x.total), 0) / parts.length) * 100) : 0 };
  };

  return (
    <div className="space-y-4">
      {active ? <EnrollPanel userId={id} batches={batches} /> : <p className="text-sm text-muted">This account is disabled. Enable it to enroll.</p>}
      <ul className="app-only card divide-y divide-line overflow-hidden">
        {rows.length === 0 && <li className="px-5 py-10 text-center text-sm text-muted">Not enrolled in any batch yet.</li>}
        {rows.map((r) => {
          const { parts, pct } = progressOf(r);
          const blocked = r.status === 'blocked';
          return (
            <li key={r.id} className="p-4">
              <div className="flex items-start gap-3">
                <Link href={`/admin/batches/${r.batch_id}`} className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold" dir="auto">{r.course}</span>
                  <span className="block text-[13px] text-muted" dir="auto">{r.batch}</span>
                </Link>
                <span className={`ap-pill ${blocked ? 'bg-red-50 text-red-700' : r.expired ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>{blocked ? 'Unenrolled' : r.expired ? 'Expired' : 'Enrolled'}</span>
              </div>
              <span className="ap-bar"><i className="progress-fill" style={{ '--w': `${pct}%` } as React.CSSProperties} /></span>
              <p className="mt-1.5 text-[13px] text-muted"><b className="text-ink">{pct}%</b>{parts.length ? ` · ${parts.map((x) => `${Math.min(x.done, x.total)}/${x.total} ${x.label}`).join(' · ')}` : ' · nothing to count yet'}</p>
              <div className="mt-2.5 flex items-center justify-between gap-3 text-[13px]">
                <span className="flex items-center gap-1.5">Until {blocked ? (r.expires_at ? dateText(r.expires_at) : 'no limit') : <AccessDate id={Number(r.id)} name={r.batch} until={r.expires_at} batchEnd={r.batch_end} expired={r.expired} />}</span>
                <EnrollmentAction id={Number(r.id)} blocked={blocked} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="site-only card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3">Batch</th>
              <th className="px-4 py-3">Progress</th>
              <th className="px-4 py-3">Access until</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-muted">Not enrolled in any batch yet.</td></tr>}
            {rows.map((r) => {
              const { parts, pct } = progressOf(r);
              const blocked = r.status === 'blocked';
              return (
                <tr key={r.id} className={blocked ? 'opacity-60' : ''}>
                  <td className="px-4 py-3">
                    <Link href={`/admin/batches/${r.batch_id}`} className="font-medium hover:text-brand-dark hover:underline">{r.batch}</Link>
                    <p className="text-xs text-muted">#{r.batch_id} · {r.course} · enrolled {when(r.created_at).split(',')[0]}{r.by ? ` by ${r.by}` : ''}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span
                        role="progressbar"
                        aria-label={`${r.batch} progress`}
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 w-28 overflow-hidden rounded-full bg-paper"
                      >
                        <span className="progress-fill block h-full rounded-full bg-brand" style={{ '--w': `${pct}%` } as React.CSSProperties} />
                      </span>
                      <span className="text-sm font-semibold tabular-nums">{pct}%</span>
                    </div>
                    <p className="mt-1 text-[12px] text-muted">
                      {parts.length ? parts.map((x) => `${Math.min(x.done, x.total)}/${x.total} ${x.label}`).join(' · ') : 'Nothing to count yet'}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {blocked ? (r.expires_at ? dateText(r.expires_at) : 'No limit') : <AccessDate id={Number(r.id)} name={r.batch} until={r.expires_at} batchEnd={r.batch_end} expired={r.expired} />}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${blocked ? 'bg-red-50 text-red-700' : r.expired ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700'}`}>
                      {blocked ? 'Unenrolled' : r.expired ? 'Expired' : 'Enrolled'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right"><EnrollmentAction id={Number(r.id)} blocked={blocked} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function Teaching({ id }: { id: number }) {
  const rows = await query<{ id: string; title: string; course: string; status: string; students: string }>(
    `SELECT b.id, b.title, c.title AS course, b.status,
            (SELECT count(*) FROM enrollments e WHERE e.batch_id = b.id AND e.status = 'allowed') AS students
       FROM batch_trainers t JOIN batches b ON b.id = t.batch_id JOIN courses c ON c.id = b.course_id
      WHERE t.user_id = $1 AND t.active AND NOT b.archived ORDER BY b.id DESC`,
    [id]
  );
  return (
    <div className="card divide-y divide-line">
      {rows.length === 0 && <p className="p-8 text-center text-sm text-muted">Not teaching any batch. Pick teachers on a batch page (Edit content).</p>}
      {rows.map((r) => (
        <Link key={r.id} href={`/admin/batches/${r.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-paper">
          <span className="min-w-0 flex-1"><span className="block font-medium">{r.title}</span><span className="text-xs text-muted">{r.course}</span></span>
          <span className="text-xs text-muted">{r.students} students</span>
        </Link>
      ))}
    </div>
  );
}

async function Invoices({ id }: { id: number }) {
  const rows = await listInvoices({ userId: id });
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Link href="/admin/invoices" className="btn-ghost">New invoice in Invoices</Link>
      </div>
      <InvoiceTable rows={rows} base="/admin/invoices" />
    </div>
  );
}

async function Payments({ id }: { id: number }) {
  const rows = await query<{ id: string; invoice_id: string; title: string; amount: string; currency: string; method: keyof typeof METHOD_LABEL; reference: string; paid_on: string; voided: boolean }>(
    `SELECT p.id, p.invoice_id, i.title, p.amount, i.currency, p.method, p.reference, to_char(p.paid_on, 'YYYY-MM-DD') AS paid_on, p.voided
       FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.user_id = $1 ORDER BY p.paid_on DESC, p.id DESC LIMIT 300`,
    [id]
  );
  return (
    <>
    <ul className="app-only card divide-y divide-line overflow-hidden">
      {rows.length === 0 && <li className="px-5 py-10 text-center text-sm text-muted">No payments yet.</li>}
      {rows.map((p) => (
        <li key={p.id}>
          <Link href={`/admin/invoices/${p.invoice_id}`} className="ap-row">
            <span className="ap-ic bg-emerald-50 text-emerald-700"><Wallet size={20} /></span>
            <span className="ap-text"><b className={p.voided ? 'line-through' : ''}>{money(Number(p.amount), p.currency)}</b><small>{p.title} · {METHOD_LABEL[p.method]} · {dateText(p.paid_on)}</small></span>
            {p.voided && <span className="ap-pill bg-paper text-muted">Voided</span>}
          </Link>
        </li>
      ))}
    </ul>
    <div className="site-only card overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
          <tr><th className="px-4 py-3">Payment</th><th className="px-4 py-3">Invoice</th><th className="px-4 py-3">Method</th><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Amount</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-muted">No payments yet.</td></tr>}
          {rows.map((p) => (
            <tr key={p.id} className={p.voided ? 'text-muted line-through' : ''}>
              <td className="px-4 py-3 font-semibold">#{p.id}</td>
              <td className="px-4 py-3"><Link href={`/admin/invoices/${p.invoice_id}`} className="hover:text-brand-dark hover:underline">#{p.invoice_id} · {p.title}</Link></td>
              <td className="px-4 py-3">{METHOD_LABEL[p.method]}{p.reference && <span className="text-xs text-muted"> · {p.reference}</span>}</td>
              <td className="px-4 py-3">{dateText(p.paid_on)}</td>
              <td className="px-4 py-3 text-right font-semibold">{money(Number(p.amount), p.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

async function Attendance({ id }: { id: number }) {
  const rows = await query<{ activity_id: string; title: string; batch: string; first_in: Date | string; minutes: string }>(
    `SELECT la.activity_id, a.title, b.title AS batch, min(la.joined_at) AS first_in, round(sum(la.seconds) / 60.0) AS minutes
       FROM live_attendance la JOIN activities a ON a.id = la.activity_id JOIN sections x ON x.id = a.section_id
       JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id
      WHERE la.user_id = $1 GROUP BY la.activity_id, a.title, b.title ORDER BY first_in DESC LIMIT 200`,
    [id]
  );
  return (
    <div className="card divide-y divide-line">
      {rows.length === 0 && <p className="p-8 text-center text-sm text-muted">No live classes attended yet.</p>}
      {rows.map((r) => (
        <div key={r.activity_id} className="flex items-center gap-3 px-5 py-3 text-sm">
          <Video size={16} className="shrink-0 text-brand" />
          <span className="min-w-0 flex-1"><span className="block font-medium">{r.title}</span><span className="text-xs text-muted">{r.batch} · joined {when(r.first_in)}</span></span>
          <span className="font-semibold">{r.minutes} min</span>
        </div>
      ))}
    </div>
  );
}

async function Activity({ id }: { id: number }) {
  const rows = await query<{ id: string; action: string; entity: string; entity_id: string | null; at: Date | string; actor: string | null; mine: boolean }>(
    `SELECT l.id, l.action, l.entity, l.entity_id, l.at, a.name AS actor, (l.user_id = $1) AS mine
       FROM audit_log l LEFT JOIN users a ON a.id = l.user_id
      WHERE l.user_id = $1 OR (l.entity = 'user' AND l.entity_id = $1)
         OR (l.entity = 'enrollment' AND l.entity_id IN (SELECT id FROM enrollments WHERE user_id = $1))
      ORDER BY l.at DESC LIMIT 100`,
    [id]
  );
  return (
    <div className="card divide-y divide-line">
      {rows.length === 0 && <p className="p-8 text-center text-sm text-muted">Nothing recorded yet.</p>}
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
          <History size={15} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1">
            <span className="font-medium capitalize">{r.action.replace(/-/g, ' ')}</span> {r.entity}
            {r.entity_id && <span className="text-muted"> #{r.entity_id}</span>}
            {!r.mine && r.actor && <span className="text-muted"> · by {r.actor}</span>}
          </span>
          <span className="shrink-0 text-xs text-muted">{when(r.at)}</span>
        </div>
      ))}
    </div>
  );
}

export default function UserProfilePage(props: PageProps<'/admin/users/[id]'>) {
  return (
    <Suspense fallback={<Skeleton shape="person" label="Loading profile…" />}>
      <Content {...props} />
    </Suspense>
  );
}

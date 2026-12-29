import { CopyId } from '@/components/CopyId';
import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, MapPin } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { formatClassTime } from '@/lib/live';
import { lorDetail, lorStaff } from '@/lib/lor';
import { letterFor } from '@/lib/lorLetters';
import { zoomConfigured } from '@/lib/zoom';
import { BADGE } from '../badge';
import { LetterPanel, RequestSettings } from './LetterPanel';
import { DecisionPanel, DisputePanel, VivaPanel } from './StaffActions';

export const metadata = { title: 'LoR request' };

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Karachi' });
const STATUS_WORD: Record<string, string> = { pending: 'being checked', viva: 'viva set', approved: 'approved', rejected: 'not approved', withdrawn: 'withdrawn' };

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-lg font-bold tracking-tight">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}

const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

async function Content({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('admin');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const r = await lorDetail(id);
  if (!r) notFound();
  const [zoomRows, staff, letter] = await Promise.all([
    query<{ id: string; label: string }>('SELECT id, label FROM zoom_accounts WHERE active ORDER BY id'),
    lorStaff(),
    r.status === 'approved' ? letterFor(id, r.courseId, r.course) : null,
  ]);
  const accounts = zoomRows.map((a) => ({ id: Number(a.id), label: a.label }));
  const handler = r.handledBy === null || staff.some((s) => s.id === r.handledBy) ? null : ((await query<{ name: string }>('SELECT name FROM users WHERE id = $1', [r.handledBy]))[0]?.name ?? null);
  const [label, tone] = BADGE[r.status];
  const rec = r.record;
  return (
    <div className="space-y-4">
      <Link href="/admin/lor" className="site-only inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Letters of Recommendation
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight" dir="auto">{r.fullName}</h1>
          <p className="text-sm text-muted">
            {r.course} · {r.batch}
          </p>
          <CopyId id={r.ref} className="mt-2" />
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${tone}`}>{label}</span>
      </div>

      {letter && (
        <LetterPanel id={r.id} ref_={r.ref} kind={letter.kind} design={letter.design} signers={letter.signers} saved={letter.letter}
          first={{
            nameOn: r.fullName, courseOn: r.course, issueDate: today(), signerId: letter.courseSigner,
            attendance: rec.held ? pct(rec.attended, rec.held) : '', marks: rec.result ? `${rec.result.obtained} / ${rec.result.total}` : '', grade: rec.result?.grade ?? '',
          }} />
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="font-bold tracking-tight">Record in this course</h2>
            <p className="text-xs text-muted">Straight from the LMS. {r.enrolledAt ? `Enrolled ${when(r.enrolledAt)}` : ''}{r.expiresAt ? ` · access until ${r.expiresAt}` : ''}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Live classes attended" value={pct(rec.attended, rec.held)} sub={`${rec.attended} of ${rec.held}`} />
              <Stat label="Recordings watched" value={pct(rec.watched, rec.videos)} sub={`${rec.watched} of ${rec.videos}`} />
              <Stat label="Exams taken" value={`${rec.taken} of ${rec.exams}`} />
              <Stat
                label="Result"
                value={rec.result ? `${rec.result.percent}% · ${rec.result.grade}` : '—'}
                sub={rec.result ? `${rec.result.passed ? 'Pass' : 'Fail'} · position ${rec.result.position}${rec.result.published ? '' : ' · not released'}` : 'No marks yet'}
              />
            </div>
          </section>

          <section className="card space-y-3 p-5 text-sm">
            <h2 className="font-bold tracking-tight">Request</h2>
            <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted">Name on letter</dt><dd dir="auto">{r.fullName}{r.fullName.trim().toLowerCase() !== r.accountName.trim().toLowerCase() && <span className="ml-1 text-xs text-amber-700">(account: {r.accountName})</span>}</dd>
              <dt className="text-muted">Email</dt><dd>{r.email}</dd>
              <dt className="text-muted">Phone</dt><dd>{r.phone || '—'}</dd>
              <dt className="text-muted">Age</dt><dd>{r.age}</dd>
              <dt className="text-muted">Address</dt>
              <dd dir="auto">
                {r.address}
                {r.mapLink && (
                  <a href={r.mapLink} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-dark">
                    <MapPin size={12} /> Map
                  </a>
                )}
              </dd>
              <dt className="text-muted">First course here</dt><dd>{r.firstCourse ? 'Yes' : 'No, has other courses'}</dd>
              <dt className="text-muted">Letter</dt><dd>{r.copy === 'hard' ? 'Printed copy (tell the charges) + one download' : 'Soft copy'}</dd>
              <dt className="text-muted">Sent</dt><dd>{when(r.createdAt)}</dd>
            </dl>
            <div>
              <p className="text-muted">Qualification and purpose</p>
              <p className="mt-1 whitespace-pre-line rounded-xl bg-brand/5 p-3" dir="auto">{r.purpose}</p>
            </div>
            {r.note && <p className="text-xs text-muted" dir="auto">Note given to the student: {r.note}</p>}
          </section>

          {r.dispute && (
            <section className="card p-5 text-sm">
              <h2 className="font-bold tracking-tight">Asked to check again · {r.dispute.status}</h2>
              <p className="mt-1 whitespace-pre-line rounded-xl bg-violet-50 p-3" dir="auto">{r.dispute.reason}</p>
              {r.dispute.reply && <p className="mt-2 text-xs text-muted" dir="auto">Reply: {r.dispute.reply}</p>}
              {r.dispute.status === 'open' && <DisputePanel id={r.id} />}
            </section>
          )}
        </div>

        <div className="space-y-4">
          {r.status === 'viva' && r.vivaAt && (
            <p className="card p-4 text-sm"><span className="font-semibold">Viva:</span> {formatClassTime(r.vivaAt)}, {r.vivaMin} min</p>
          )}
          {r.status === 'viva' && r.vivaMissedAt && (
            <section className="card border-amber-300 p-4 text-sm">
              <p className="font-semibold text-amber-800">The student missed the viva and asked for a new time</p>
              {r.vivaMissedNote && <p className="mt-1 whitespace-pre-line" dir="auto">{r.vivaMissedNote}</p>}
              <p className="mt-1 text-xs text-muted">Set a new time below (the old Zoom meeting is removed), or decide without a viva.</p>
            </section>
          )}
          <VivaPanel id={r.id} status={r.status} vivaAt={r.vivaAt} vivaMin={r.vivaMin} account={r.zoomAccount} accounts={accounts} zoomReady={zoomConfigured()} />
          <DecisionPanel id={r.id} status={r.status} />
          <RequestSettings id={r.id} handledBy={r.handledBy} handler={handler} staff={staff} copy={r.copy} />
          <section className="card p-5">
            <h2 className="font-bold tracking-tight">History</h2>
            <ol className="mt-2 space-y-2 text-sm">
              {r.history.map((h, i) => (
                <li key={i} className="border-l-2 border-brand/40 pl-3">
                  <p className="font-semibold">{h.from === h.to ? (h.note || STATUS_WORD[h.to]) : `Now ${STATUS_WORD[h.to] ?? h.to}`}</p>
                  {h.vivaAt && <p className="text-xs">Viva {formatClassTime(h.vivaAt)}</p>}
                  {h.from !== h.to && h.note && <p className="text-xs" dir="auto">{h.note}</p>}
                  <p className="text-xs text-muted">{when(h.at)}{h.actor ? ` · ${h.actor}` : ''}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

export default function LorRequestPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton shape="editor" />}>
      <Content {...props} />
    </Suspense>
  );
}

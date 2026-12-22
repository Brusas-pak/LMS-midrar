import { Suspense } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronLeft, ExternalLink, FileSignature } from 'lucide-react';
import { StudentShell } from '@/components/StudentShell';
import { requireUser } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { formatClassTime } from '@/lib/live';
import { finishingCourse, lorCourses, myLors, vivaOpen, type MyLor } from '@/lib/lor';
import { LorForm } from './LorForm';
import { DisputeBox, VivaButton, WithdrawButton } from './LorActions';

export const metadata = { title: 'Letter of Recommendation' };

/** Requests sent before the LoR moved into the LMS stay on the old portal. */
const OLD_PORTAL = 'https://lor-midrar.vercel.app/track';

const STEPS = ['Request sent', 'Viva', 'Decision', 'Letter'];
const stepOf = (s: MyLor['status']) => (s === 'pending' ? 1 : s === 'viva' ? 2 : 3);
/** Read once per request, outside render (the lint purity rule). */
const nowMs = () => Date.now();
/** Pakistan date `days` from today, YYYY-MM-DD. */
const pkDay = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date(nowMs() + days * 86400000));
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' });

const BADGE: Record<MyLor['status'], [string, string]> = {
  pending: ['Being checked', 'bg-amber-100 text-amber-800'],
  viva: ['Viva set', 'bg-sky-100 text-sky-800'],
  approved: ['Approved', 'bg-emerald-100 text-emerald-800'],
  rejected: ['Not approved', 'bg-red-100 text-red-700'],
  withdrawn: ['Withdrawn', 'bg-gray-100 text-gray-700'],
};

function Request({ r, now }: { r: MyLor; now: number }) {
  const [label, tone] = BADGE[r.status];
  const done = r.status === 'withdrawn' ? -1 : stepOf(r.status);
  const canJoin = r.status === 'viva' && vivaOpen(r.vivaAt, r.vivaMin, now);
  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-bold tracking-tight">{r.course}</h2>
          <p className="text-xs text-muted">{r.batch} · {r.ref} · sent {day(r.createdAt)} · {r.copy === 'hard' ? 'printed copy' : 'soft copy'}</p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
      </div>

      {done > 0 && (
        <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className="text-center">
              <span className={`block h-1.5 rounded-full ${i < done ? 'bg-brand' : 'bg-line'}`} />
              <span className={`mt-1 block text-[11px] ${i < done ? 'font-semibold' : 'text-muted'}`}>{s}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-4 space-y-3 text-sm">
        {r.status === 'pending' && <p className="text-muted">The faculty is checking your record. You will get a viva time here and by email.</p>}
        {r.status === 'viva' && r.vivaAt && (
          <div className="rounded-xl border border-brand/40 bg-brand/5 p-3">
            <p className="font-semibold">Viva on {formatClassTime(r.vivaAt)} (Pakistan time), about {r.vivaMin ?? 20} minutes</p>
            <p className="mt-0.5 text-xs text-muted">The button opens 15 minutes before. Wait in Zoom until the teacher lets you in.</p>
            <div className="mt-2">
              <VivaButton id={r.id} open={canJoin} label={canJoin ? 'Join viva' : 'Join viva (opens 15 min before)'} />
            </div>
          </div>
        )}
        {r.status === 'approved' && (
          <p className="flex items-start gap-2 text-emerald-700">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            <span>Approved. We are preparing your signed letter; it will appear here when it is ready.{r.note ? ` Note: ${r.note}` : ''}</span>
          </p>
        )}
        {r.status === 'rejected' && (
          <>
            <p className="text-red-700" dir="auto">Not approved.{r.note ? ` Reason: ${r.note}` : ''}</p>
            {r.dispute ? (
              <div className="rounded-xl bg-brand/5 p-3">
                <p className="text-xs font-semibold">
                  Your request to check again:{' '}
                  {r.dispute.status === 'open' ? 'waiting for an answer' : r.dispute.status === 'accepted' ? 'accepted' : 'answered, the decision stays'}
                </p>
                {r.dispute.reply && <p className="mt-1" dir="auto">{r.dispute.reply}</p>}
              </div>
            ) : (
              r.disputeUntil && <DisputeBox id={r.id} until={day(r.disputeUntil)} />
            )}
          </>
        )}
        {r.status === 'pending' && r.dispute?.status === 'accepted' && r.dispute.reply && (
          <p className="rounded-xl bg-brand/5 p-3 text-xs" dir="auto">We are checking again: {r.dispute.reply}</p>
        )}
        {(r.status === 'pending' || r.status === 'viva') && <WithdrawButton id={r.id} />}
      </div>
    </article>
  );
}

async function Content({ searchParams }: { searchParams: Promise<{ batch?: string | string[] }> }) {
  const user = await requireUser('student');
  const asked = Number([(await searchParams).batch].flat()[0]);
  const [mine, courses, me] = await Promise.all([
    myLors(user.id),
    lorCourses(user.id),
    queryOne<{ phone: string; city: string; country: string }>('SELECT phone, city, country FROM users WHERE id = $1', [user.id]),
  ]);
  const now = nowMs();
  // The course from the dashboard link if it is one of theirs, else the one finishing now. Only a first choice.
  const initial = courses.some((c) => c.batchId === asked) ? asked : finishingCourse(courses, pkDay(0), pkDay(-60), pkDay(14));
  // While a request is open, the form for another course stays folded away.
  const busy = mine.some((r) => r.status === 'pending' || r.status === 'viva');
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> My courses
      </Link>
      <header className="flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand">
          <FileSignature size={22} />
        </span>
        <div>
          <h1 className="text-xl font-bold tracking-tight">Letter of Recommendation</h1>
          <p className="text-sm text-muted">For admission, a scholarship or a job. Send the request, sit a short viva, then get your signed letter.</p>
        </div>
      </header>

      {mine.map((r) => <Request key={r.id} r={r} now={now} />)}

      {courses.length > 0 ? (
        <LorForm courses={courses} initial={initial} folded={busy} name={user.name} phone={me?.phone ?? ''} place={[me?.city, me?.country].filter(Boolean).join(', ')} />
      ) : (
        !mine.length && <p className="card p-5 text-sm text-muted">You can ask for a letter once you are enrolled in a course.</p>
      )}

      <p className="text-xs text-muted">
        Sent a request on the old LoR portal before?{' '}
        <a href={OLD_PORTAL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-dark">
          Track it there <ExternalLink size={12} />
        </a>
      </p>
    </div>
  );
}

export default function LorPage({ searchParams }: PageProps<'/dashboard/lor'>) {
  return (
    <StudentShell>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Content searchParams={searchParams} />
      </Suspense>
    </StudentShell>
  );
}

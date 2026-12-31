import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronLeft, FileSignature } from 'lucide-react';
import { StudentShell } from '@/components/StudentShell';
import { requireUser } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { formatClassTime } from '@/lib/live';
import { finishingCourse, lorCourses, myLors, vivaOpen, type MyLor } from '@/lib/lor';
import { CopyId } from '@/components/CopyId';
import { LorForm } from './LorForm';
import { LorList } from './LorList';
import { DisputeBox, LetterBox, MissedVivaBox, VivaButton } from './LorActions';

export const metadata = { title: 'Letter of Recommendation' };

type Step = { label: string; state: 'done' | 'skipped' | 'todo' };

/**
 * The steps a request went through. A first decision of "not approved" followed by a request to check
 * again gets its own line (sent, not approved, check again, viva, final decision, letter), so the student
 * never sees "Viva" before a "Decision" they already had.
 */
function stepsOf(r: MyLor): Step[] {
  const s = r.status;
  const mark = (label: string, done: boolean, skipped = false): Step => ({ label, state: skipped ? 'skipped' : done ? 'done' : 'todo' });
  if (r.dispute) {
    const d = r.dispute.status;
    if (d !== 'accepted') {
      return [mark('Request sent', true), mark('Not approved', true), mark('Check again asked', true), mark(d === 'open' ? 'Answer' : 'Decision stays', d === 'declined')];
    }
    const decided = s === 'approved' || s === 'rejected';
    return [
      mark('Request sent', true),
      mark('Not approved', true),
      mark('Checking again', true),
      decided && !r.recheckViva ? mark('No viva', true, true) : mark('Viva', s === 'viva' || decided),
      mark('Final decision', decided),
      mark('Letter', !!r.letter),
    ];
  }
  const n = s === 'pending' ? 1 : s === 'viva' ? 2 : r.letter ? 4 : 3;
  return ['Request sent', 'Viva', 'Decision', 'Letter'].map((label, i) => (i === 1 && i < n && !r.hadViva ? mark('No viva', true, true) : mark(label, i < n)));
}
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
  const steps = r.status === 'withdrawn' ? [] : stepsOf(r);
  const canJoin = r.status === 'viva' && vivaOpen(r.vivaAt, r.vivaMin, now);
  // The viva time (plus 30 minutes) has passed and no decision yet: they may have missed it.
  const vivaPast = r.status === 'viva' && !!r.vivaAt && now > new Date(r.vivaAt).getTime() + ((r.vivaMin ?? 15) + 30) * 60_000;
  return (
    <article className="card p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold tracking-tight">{r.course}</h2>
          <p className="text-xs text-muted">{r.batch} · sent {day(r.createdAt)} · {r.copy === 'hard' ? 'printed copy' : 'soft copy'}</p>
          <CopyId id={r.ref} className="mt-2" />
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
      </div>

      {steps.length > 0 && (
        <ol className={`mt-4 grid gap-1.5 ${steps.length > 4 ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-4'}`} aria-label="Steps">
          {steps.map((st, i) => (
            <li key={i} className="text-center">
              <span className={`block h-1.5 rounded-full ${st.state === 'done' ? (st.label === 'Not approved' ? 'bg-red-400' : 'bg-brand') : 'bg-line'}`} />
              <span className={`mt-1 block text-[12px] ${st.state === 'done' ? 'font-semibold' : 'text-muted'}`}>{st.label}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-4 space-y-3 text-sm empty:hidden">
        {r.status === 'pending' && <p className="text-muted">The faculty is checking your record. You will get a viva time here and by email.</p>}
        {r.status === 'viva' && r.vivaAt && (
          <div className="rounded-xl border border-brand/40 bg-brand/5 p-3">
            <p className="font-semibold">Viva on {formatClassTime(r.vivaAt)} (Pakistan time)</p>
            <p className="mt-0.5 text-xs text-muted">A short talk of 10 to 15 minutes. Please be on time, then wait in Zoom until the teacher lets you in.</p>
            {!vivaPast && (
              <div className="mt-2">
                <VivaButton id={r.id} open={canJoin} label={canJoin ? 'Join viva' : 'Join viva (opens at your viva time)'} />
              </div>
            )}
          </div>
        )}
        {vivaPast &&
          (r.vivaMissedAt ? (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">You asked for a new viva time. The office will set it and tell you here and by email.</p>
          ) : (
            <MissedVivaBox id={r.id} />
          ))}
        {r.status === 'approved' && (
          <p className="flex items-start gap-2 text-emerald-700">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            <span>{r.letter ? (r.letter.left > 0 ? 'Approved. Your signed letter is ready.' : 'Approved. You have your signed letter.') : 'Approved. We are preparing your signed letter; it will appear here when it is ready.'}{r.note ? ` Note: ${r.note}` : ''}</span>
          </p>
        )}
        {r.status === 'approved' && r.letter && <LetterBox id={r.id} name={r.ref} left={r.letter.left} printed={r.copy === 'hard'} />}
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
      </div>
    </article>
  );
}

async function Content({ searchParams }: { searchParams: Promise<{ batch?: string | string[]; id?: string | string[] }> }) {
  const user = await requireUser('student');
  const sp = await searchParams;
  const asked = Number([sp.batch].flat()[0]);
  const ref = String([sp.id].flat()[0] ?? '').trim().toUpperCase();
  const first = /^LOR-\d{4}-[0-9A-Z]{4,12}$/.test(ref) ? ref : '';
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
      <Link href="/dashboard" className="site-only inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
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

      <LorList key={first} first={first} items={mine.map((r) => ({ id: r.id, ref: r.ref, status: r.status === 'approved' && r.letter ? 'Approved, letter ready' : BADGE[r.status][0], words: `${r.ref} ${r.course} ${r.batch} ${BADGE[r.status][0]}`, node: <Request r={r} now={now} /> }))} />

      {courses.length > 0 ? (
        <LorForm courses={courses} initial={initial} folded={busy} name={user.name} phone={me?.phone ?? ''} place={[me?.city, me?.country].filter(Boolean).join(', ')} />
      ) : (
        !mine.length && <p className="card p-5 text-sm text-muted">You can ask for a letter once you are enrolled in a course.</p>
      )}

    </div>
  );
}

export default function LorPage({ searchParams }: PageProps<'/dashboard/lor'>) {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="letters" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </StudentShell>
  );
}

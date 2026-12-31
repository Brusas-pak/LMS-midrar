import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { RichText, SIZE_CLASS, cleanStyle } from '@/components/RichText';
import { notFound } from 'next/navigation';
import { CheckCircle2, ChevronLeft, CircleX, CalendarDays, Clock, Clock3, Lock } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { openableActivity } from '@/lib/access';
import { attemptsOf, closeExpired, examWindow, formatExamTime, getExam, questionsOf } from '@/lib/exam';
import { StudentShell } from '@/components/StudentShell';
import { ExamRunner, StartButton } from './ExamRunner';

export const metadata = { title: 'Exam' };

/** The server's time, sent with the page so a wrong phone clock does not change the countdown. */
const serverClock = () => Date.now();

async function Exam({ params }: PageProps<'/learn/[id]/exam/[aid]'>) {
  const user = await requireUser();
  const { id, aid } = await params;
  const item = await openableActivity(user, Number(aid));
  if (!item || String(item.batch_id) !== id || item.kind !== 'exam') notFound();
  const exam = await getExam(Number(item.id));
  if (!exam) notFound();
  const examId = Number(item.id);
  if (user.role === 'student') await closeExpired(user.id, examId);
  const win = examWindow(exam);
  const tries = user.role === 'student' ? await attemptsOf(user.id, examId) : [];
  const running = tries.find((a) => !a.submitted_at);
  const done = tries.filter((a) => a.submitted_at);
  const left = exam.max_attempts - tries.length;
  const questions = await questionsOf(examId);
  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);

  const header = (
    <>
      <Link href={`/learn/${id}?subject=${item.subject_id}&tab=exams`} className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Back to course
      </Link>
      <h1 dir="auto" className="text-2xl font-bold tracking-tight">
        <RichText text={item.title} />
      </h1>
      <div className="exam-facts mb-6 mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-paper px-3 py-1 font-medium">
          {questions.length} question{questions.length === 1 ? '' : 's'} · {totalMarks} mark{totalMarks === 1 ? '' : 's'}
        </span>
        <span className="flex items-center gap-1.5 rounded-full bg-paper px-3 py-1 font-medium">
          <Clock size={14} /> {exam.duration_min} min
        </span>
        <span className="rounded-full bg-paper px-3 py-1 font-medium">Pass {exam.pass_percent}%</span>
        <span className="flex basis-full items-center gap-1.5 text-muted sm:basis-auto sm:pl-1">
          <CalendarDays size={14} className="shrink-0" />
          {formatExamTime(exam.opens_at)} → {formatExamTime(exam.closes_at)}
        </span>
      </div>
    </>
  );

  // An attempt in progress: questions without the right answers, and the deadline fixed by the server.
  if (running) {
    const byId = new Map(questions.map((q) => [Number(q.id), q]));
    const qs = running.question_ids
      .map((qid) => byId.get(Number(qid)))
      .filter((q) => !!q)
      .map((q) => ({ id: Number(q.id), kind: q.kind, prompt: q.prompt, options: q.options, marks: q.marks, promptTr: q.prompt_tr, optionsTr: q.options_tr, style: cleanStyle(q.style) }));
    return (
      <>
        {header}
        <ExamRunner
          attemptId={Number(running.id)}
          deadline={new Date(running.deadline).getTime()}
          serverNow={serverClock()}
          questions={qs}
          saved={running.answers}
        />
      </>
    );
  }

  const showAnswers = exam.show_answers && win === 'closed';
  const last = done.at(-1);
  return (
    <>
      {header}
      {done.length > 0 && (
        <div className="card rise mb-4 overflow-hidden">
          <h2 className="border-b border-line px-5 py-3 text-sm font-bold tracking-tight">Your results</h2>
          <ul className="divide-y divide-line">
            {done.map((a) => {
              const pct = a.total ? Math.round(((a.score ?? 0) / a.total) * 100) : 0;
              const passed = pct >= exam.pass_percent;
              const waiting = a.needs_marking;
              return (
                <li key={a.id} className="flex items-center gap-4 px-5 py-3">
                  {waiting ? <Clock3 className="text-amber-600" size={22} /> : passed ? <CheckCircle2 className="text-emerald-600" size={22} /> : <CircleX className="text-red-500" size={22} />}
                  <div className="flex-1">
                    <p className="text-sm font-semibold">
                      Attempt {a.attempt_no}: {waiting ? `${a.score} so far, out of ${a.total}` : `${a.score}/${a.total} (${pct}%)`}
                    </p>
                    {waiting && <p className="text-xs text-amber-700">Your written answers are being marked by a teacher. The full score shows here when it is done.</p>}
                    <p className="text-xs text-muted">
                      Submitted {formatExamTime(a.submitted_at!)}
                      {a.auto_closed && ' · time ran out'}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${waiting ? 'bg-amber-50 text-amber-700' : passed ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                    {waiting ? 'Being marked' : passed ? 'Passed' : 'Not passed'}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {showAnswers && last && (
        <div className="card rise mb-4 p-5">
          <h2 className="mb-3 text-sm font-bold tracking-tight">Right answers</h2>
          <ol className="space-y-4">
            {questions.map((q, i) => {
              const raw = last.answers[String(q.id)];
              const mine = Array.isArray(raw) ? raw : [];
              const written = q.kind === 'short' || q.kind === 'long';
              const given = last.written?.[String(q.id)];
              return (
                <li key={q.id} className="text-sm">
                  <p dir={cleanStyle(q.style).dir} className={`whitespace-pre-line font-medium ${SIZE_CLASS[cleanStyle(q.style).size]}`}>
                    {i + 1}. <RichText text={q.prompt} />
                  </p>
                  {q.prompt_tr && (
                    <p dir="auto" className="whitespace-pre-line text-muted">
                      <RichText text={q.prompt_tr} />
                    </p>
                  )}
                  {written && (
                    <div className="mt-1 space-y-1">
                      <p className="whitespace-pre-line rounded-lg bg-paper/60 px-3 py-2" dir="auto">{typeof raw === 'string' && raw.trim() ? raw : 'No answer written.'}</p>
                      <p className="text-xs text-muted">{typeof given === 'number' ? `Marks: ${given} of ${q.marks}` : last.needs_marking ? 'Not marked yet' : `Marks: 0 of ${q.marks}`}</p>
                    </div>
                  )}
                  <ul className="mt-1 space-y-0.5">
                    {q.options.map((o, k) => (
                      <li key={k} className={q.correct.includes(k) ? 'font-semibold text-emerald-700' : mine.includes(k) ? 'text-red-600 line-through' : 'text-muted'}>
                        <span dir="auto"><RichText text={o} /></span>
                        {q.options_tr?.[k] && <span dir="auto" className="ms-2 opacity-70">· <RichText text={q.options_tr[k]} /></span>}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="card rise flex flex-col items-center gap-3 px-6 py-10 text-center">
        {user.role !== 'student' ? (
          <p className="text-sm text-muted">Staff preview. Students start the exam from here; questions are managed in the admin panel.</p>
        ) : win === 'before' ? (
          <>
            <span className="grid h-14 w-14 place-items-center rounded-full bg-blue-50 text-blue-600"><Lock size={24} /></span>
            <p className="font-semibold">This exam is locked until {formatExamTime(exam.opens_at)}</p>
            <p className="text-sm text-muted">The time is checked on our server, so changing your phone&apos;s clock will not open it.</p>
          </>
        ) : win === 'closed' ? (
          <p className="text-sm text-muted">This exam has closed.</p>
        ) : left <= 0 ? (
          <p className="text-sm text-muted">You have used all your attempts.</p>
        ) : (
          <>
            <p className="max-w-md text-sm text-muted">
              Once you start, the timer runs on our server and does not stop if you close the page. Answers are saved as you pick them.
              {exam.max_attempts > 1 && ` Attempts left: ${left}.`}
            </p>
            <StartButton examId={examId} label={done.length ? 'Try again' : 'Start exam'} />
          </>
        )}
      </div>
    </>
  );
}

export default function ExamPage(props: PageProps<'/learn/[id]/exam/[aid]'>) {
  return (
    <StudentShell focus>
      <Suspense fallback={<Skeleton shape="exam" />}>
        <Exam {...props} />
      </Suspense>
    </StudentShell>
  );
}

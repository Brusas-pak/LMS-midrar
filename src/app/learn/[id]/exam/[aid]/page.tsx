import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CheckCircle2, ChevronLeft, CircleX, Clock, Lock } from 'lucide-react';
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
      <Link href={`/learn/${id}?tab=exams`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Back to course
      </Link>
      <h1 className="text-xl font-bold tracking-tight">{item.title}</h1>
      <p className="mb-5 mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
        <span>{questions.length} questions · {totalMarks} marks</span>
        <span className="flex items-center gap-1"><Clock size={14} /> {exam.duration_min} min</span>
        <span>Pass {exam.pass_percent}%</span>
        <span>Open {formatExamTime(exam.opens_at)} – {formatExamTime(exam.closes_at)}</span>
      </p>
    </>
  );

  // An attempt in progress: questions without the right answers, and the deadline fixed by the server.
  if (running) {
    const byId = new Map(questions.map((q) => [Number(q.id), q]));
    const qs = running.question_ids
      .map((qid) => byId.get(Number(qid)))
      .filter((q) => !!q)
      .map((q) => ({ id: Number(q.id), kind: q.kind, prompt: q.prompt, options: q.options, marks: q.marks, promptTr: q.prompt_tr, optionsTr: q.options_tr }));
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
              return (
                <li key={a.id} className="flex items-center gap-4 px-5 py-3">
                  {passed ? <CheckCircle2 className="text-emerald-600" size={22} /> : <CircleX className="text-red-500" size={22} />}
                  <div className="flex-1">
                    <p className="text-sm font-semibold">
                      Attempt {a.attempt_no}: {a.score}/{a.total} ({pct}%)
                    </p>
                    <p className="text-xs text-muted">
                      Submitted {formatExamTime(a.submitted_at!)}
                      {a.auto_closed && ' · time ran out'}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${passed ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                    {passed ? 'Passed' : 'Not passed'}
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
              const mine = last.answers[String(q.id)] ?? [];
              return (
                <li key={q.id} className="text-sm">
                  <p dir="auto" className="font-medium">{i + 1}. {q.prompt}</p>
                  {q.prompt_tr && <p dir="auto" className="text-muted">{q.prompt_tr}</p>}
                  <ul className="mt-1 space-y-0.5">
                    {q.options.map((o, k) => (
                      <li key={k} className={q.correct.includes(k) ? 'font-semibold text-emerald-700' : mine.includes(k) ? 'text-red-600 line-through' : 'text-muted'}>
                        <span dir="auto">{o}</span>
                        {q.options_tr?.[k] && <span dir="auto" className="ml-2 opacity-70">· {q.options_tr[k]}</span>}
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
    <StudentShell>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Exam {...props} />
      </Suspense>
    </StudentShell>
  );
}

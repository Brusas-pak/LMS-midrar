import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { staffCanSeeSubject } from '@/lib/access';
import { query, queryOne } from '@/lib/db';
import { examWindow, formatExamTime, getExam, isWritten, questionsOf, toPkInput } from '@/lib/exam';
import { ExamEditor } from './ExamEditor';
import { translateConfigured } from '@/lib/translate';
import { cleanStyle } from '@/components/RichText';

export const metadata = { title: 'Exam' };

async function Content({ params }: PageProps<'/admin/exams/[id]'>) {
  const user = await requireUser('admin', 'trainer');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const item = await queryOne<{ title: string; visible: boolean; batch_id: string; subject_id: string; batch: string; subject: string }>(
    `SELECT a.title, a.visible, s.batch_id, s.id AS subject_id, b.title AS batch, s.title AS subject
       FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id
      WHERE a.id = $1 AND a.kind = 'exam' AND NOT a.archived`,
    [id]
  );
  if (item && !(await staffCanSeeSubject(user, Number(item.subject_id)))) notFound();
  const exam = item ? await getExam(id) : null;
  if (!item || !exam) notFound();
  const questions = await questionsOf(id);
  const results = await query<{ name: string; email: string; attempt_no: number; started_at: Date; submitted_at: Date | null; score: number | null; total: number | null; auto_closed: boolean }>(
    `SELECT u.name, u.email, t.attempt_no, t.started_at, t.submitted_at, t.score, t.total, t.auto_closed
       FROM exam_attempts t JOIN users u ON u.id = t.user_id WHERE t.activity_id = $1 ORDER BY t.started_at DESC LIMIT 500`,
    [id]
  );
  const win = examWindow(exam);
  const hasWritten = questions.some((q) => isWritten(q.kind));
  const toMark = hasWritten ? Number((await queryOne<{ n: string }>('SELECT count(*) AS n FROM exam_attempts WHERE activity_id = $1 AND needs_marking', [id]))?.n ?? 0) : 0;

  return (
    <>
      <Link href={`/admin/batches/${item.batch_id}?subject=${item.subject_id}`} className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {item.batch} · {item.subject}
      </Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{item.title}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${win === 'open' ? 'bg-emerald-50 text-emerald-700' : win === 'before' ? 'bg-blue-50 text-blue-700' : 'bg-paper text-muted'}`}>
          {win === 'open' ? 'Open now' : win === 'before' ? `Opens ${formatExamTime(exam.opens_at)}` : 'Closed'}
        </span>
        {!item.visible && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">Hidden from students</span>}
        {hasWritten && (
          <Link href={`/admin/exams/${id}/marking`} className={`ms-auto ${toMark ? 'btn-primary' : 'btn-ghost'} py-1.5 text-sm`}>
            Mark written answers{toMark ? ` · ${toMark} waiting` : ''}
          </Link>
        )}
      </div>
      <ExamEditor
        examId={id}
        canEdit={user.role === 'admin'}
        locked={results.length > 0}
        settings={{
          opens: toPkInput(exam.opens_at),
          closes: toPkInput(exam.closes_at),
          durationMin: exam.duration_min,
          passPercent: exam.pass_percent,
          maxAttempts: exam.max_attempts,
          showAnswers: exam.show_answers,
          shuffle: exam.shuffle,
        }}
        translateReady={translateConfigured()}
        questions={questions.map((q) => ({ id: Number(q.id), kind: q.kind, prompt: q.prompt, options: q.options, correct: q.correct, marks: q.marks, promptTr: q.prompt_tr ?? '', optionsTr: q.options_tr ?? [], style: cleanStyle(q.style), modelAnswer: q.model_answer ?? '' }))}
        results={results.map((r) => ({
          name: r.name,
          email: user.role === 'admin' ? r.email : '', // contact details are for the office only
          attempt: r.attempt_no,
          started: formatExamTime(r.started_at),
          submitted: r.submitted_at ? formatExamTime(r.submitted_at) : null,
          score: r.score,
          total: r.total,
          auto: r.auto_closed,
          passed: r.score !== null && r.total ? (r.score / r.total) * 100 >= exam.pass_percent : null,
        }))}
      />
    </>
  );
}

export default function ExamPage(props: PageProps<'/admin/exams/[id]'>) {
  return (
    <div className="mx-auto max-w-[1680px]">
      <Suspense fallback={<Skeleton shape="editor" />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}

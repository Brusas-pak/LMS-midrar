import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { staffCanSeeSubject } from '@/lib/access';
import { query, queryOne } from '@/lib/db';
import { formatExamTime, isWritten, questionsOf, type Attempt } from '@/lib/exam';
import { MarkForm } from './MarkForm';

export const metadata = { title: 'Mark written answers' };

async function Content({ params, searchParams }: PageProps<'/admin/exams/[id]/marking'>) {
  const user = await requireUser('admin', 'trainer');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const show = (await searchParams).show === 'all' ? 'all' : 'waiting';
  const item = await queryOne<{ title: string; batch_id: string; subject_id: string; batch: string; subject: string }>(
    `SELECT a.title, s.batch_id, s.id AS subject_id, b.title AS batch, s.title AS subject
       FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id
      WHERE a.id = $1 AND a.kind = 'exam' AND NOT a.archived`,
    [id]
  );
  if (!item || !(await staffCanSeeSubject(user, Number(item.subject_id)))) notFound();

  const written = (await questionsOf(id)).filter((q) => isWritten(q.kind));
  const ids = new Set(written.map((q) => String(q.id)));
  const rows = await query<Attempt & { name: string }>(
    `SELECT t.*, u.name FROM exam_attempts t JOIN users u ON u.id = t.user_id
      WHERE t.activity_id = $1 AND t.submitted_at IS NOT NULL ${show === 'waiting' ? 'AND t.needs_marking' : ''}
      ORDER BY t.needs_marking DESC, t.submitted_at LIMIT 200`,
    [id]
  );
  const waiting = await queryOne<{ n: string }>('SELECT count(*) AS n FROM exam_attempts WHERE activity_id = $1 AND needs_marking', [id]);

  return (
    <>
      <Link href={`/admin/exams/${id}`} className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {item.title}
      </Link>
      <h1 className="site-only text-2xl font-bold tracking-tight">Mark written answers</h1>
      <p className="mb-4 text-sm text-muted">
        {item.batch} · {item.subject} · {Number(waiting?.n ?? 0)} waiting. A student&apos;s score and result update when you save.
      </p>
      <div className="mb-4 flex gap-2">
        {(['waiting', 'all'] as const).map((k) => (
          <Link
            key={k}
            href={`/admin/exams/${id}/marking${k === 'all' ? '?show=all' : ''}`}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${show === k ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line text-muted'}`}
          >
            {k === 'waiting' ? 'Waiting' : 'All submitted'}
          </Link>
        ))}
      </div>
      {written.length === 0 ? (
        <p className="card px-5 py-8 text-center text-sm text-muted">This exam has no written questions.</p>
      ) : rows.length === 0 ? (
        <p className="card px-5 py-8 text-center text-sm text-muted">{show === 'waiting' ? 'Nothing left to mark.' : 'No one has submitted yet.'}</p>
      ) : (
        <ul className="space-y-4">
          {rows.map((a) => {
            const mine = written.filter((q) => a.question_ids.map(String).includes(String(q.id)));
            return (
              <li key={a.id} className="card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {a.name} <span className="text-xs font-normal text-muted">· attempt {a.attempt_no} · submitted {formatExamTime(a.submitted_at!)}</span>
                  </p>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${a.needs_marking ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                    {a.needs_marking ? 'Waiting' : `Marked · ${a.score}/${a.total}`}
                  </span>
                </div>
                <MarkForm
                  attemptId={Number(a.id)}
                  items={mine.map((q) => {
                    const t = a.answers[String(q.id)];
                    return {
                      id: String(q.id),
                      prompt: q.prompt,
                      model: q.model_answer ?? '',
                      max: q.marks,
                      answer: typeof t === 'string' ? t : '',
                      given: ids.has(String(q.id)) && typeof a.written?.[String(q.id)] === 'number' ? a.written[String(q.id)] : null,
                    };
                  })}
                />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function MarkingPage(props: PageProps<'/admin/exams/[id]/marking'>) {
  return (
    <div className="mx-auto max-w-4xl">
      <Suspense fallback={<Skeleton shape="titledStack" />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}

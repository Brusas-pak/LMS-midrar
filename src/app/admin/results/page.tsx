import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronRight, ClipboardList } from 'lucide-react';
import { ToMark } from '../AppStaffHome';
import { requireUser } from '@/lib/auth';
import { teachesBatch, teachesSubject } from '@/lib/access';
import { query } from '@/lib/db';

export const metadata = { title: 'Results' };

async function List() {
  const user = await requireUser('admin', 'trainer');
  const rows = await query<{ id: string; title: string; course: string; exams: string; students: string; published: boolean | null }>(
    `SELECT b.id, b.title, c.title AS course,
            (SELECT COUNT(*) FROM activities a JOIN sections s ON s.id = a.section_id JOIN subjects sb ON sb.id = s.subject_id
              WHERE sb.batch_id = b.id AND a.kind = 'exam' AND NOT a.archived AND ($1::bigint IS NULL OR ${teachesSubject('$1', 'sb')})) AS exams,
            (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id = b.id) AS students,
            r.published
       FROM batches b JOIN courses c ON c.id = b.course_id LEFT JOIN batch_results r ON r.batch_id = b.id
      WHERE NOT b.archived AND ($1::bigint IS NULL OR ${teachesBatch()})
      ORDER BY b.id DESC`,
    [user.role === 'admin' ? null : user.id]
  );
  const marking = <div className="app-only"><ToMark mine={user.role === 'admin' ? null : user.id} always /><h2 className="ap-h">Result sheets</h2></div>;
  const withExams = rows.filter((r) => Number(r.exams) > 0);
  if (!withExams.length)
    return (
      <>{marking}<div className="app-flush card mt-6 grid place-items-center p-10 text-center text-sm text-muted">
        <ClipboardList className="mb-2 text-brand" size={28} />
        No batch has exams yet. Add an exam inside a batch&apos;s subject first.
      </div></>
    );
  return (
    <>
    {marking}
    <div className="app-flush card mt-6 divide-y divide-line/70">
      {withExams.map((b) => (
        <Link key={b.id} href={`/admin/batches/${b.id}/results`} className="flex items-center gap-4 px-5 py-4 hover:bg-paper/60">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">{b.course}</p>
            <p className="truncate font-semibold">{b.title}</p>
          </div>
          <span className="hidden text-sm text-muted sm:inline">{b.exams} exams · {b.students} students</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${b.published ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
            {b.published ? 'Released' : 'Not released'}
          </span>
          <ChevronRight size={18} className="text-muted" />
        </Link>
      ))}
    </div>
    </>
  );
}

export default function ResultsIndex() {
  return (
    <div className="mx-auto max-w-[1680px]">
      <h1 className="site-only text-2xl font-bold tracking-tight">Results</h1>
      <p className="site-only mt-1 text-sm text-muted">Marks come from the exams inside each subject. Release a batch&apos;s result to let its students see their result card.</p>
      <Suspense fallback={<div className="mt-6"><Skeleton shape="table" /></div>}>
        <List />
      </Suspense>
    </div>
  );
}

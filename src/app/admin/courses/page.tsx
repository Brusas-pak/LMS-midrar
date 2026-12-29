import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { teachesBatch, teachesSubject } from '@/lib/access';
import { Board, type BoardQualification } from './Board';

export const metadata = { title: 'Courses' };

type R = { id: string; title: string; parent: string | null; status?: string; start_date?: string | null; end_date?: string | null; subjects?: string; students?: string; cover_key?: string | null };

async function loadBoard(trainerId: number | null): Promise<BoardQualification[]> {
  const [quals, courses, batches] = await Promise.all([
    query<R>('SELECT id, title, NULL AS parent FROM qualifications WHERE NOT archived ORDER BY sort, id'),
    query<R>('SELECT id, title, qualification_id AS parent FROM courses WHERE NOT archived ORDER BY sort, id'),
    query<R>(
      `SELECT b.id, b.title, b.course_id AS parent, b.status, b.start_date::text, b.end_date::text, b.cover_key,
              (SELECT count(*) FROM subjects s WHERE s.batch_id = b.id AND NOT s.archived AND ($1::bigint IS NULL OR ${teachesSubject()})) AS subjects,
              (SELECT count(*) FROM enrollments e WHERE e.batch_id = b.id AND e.status = 'allowed') AS students
         FROM batches b
        WHERE NOT b.archived AND ($1::bigint IS NULL OR ${teachesBatch()})
        ORDER BY b.sort, b.id`,
      [trainerId]
    ),
  ]);
  const board = quals.map((q) => ({
    id: Number(q.id),
    title: q.title,
    courses: courses
      .filter((c) => c.parent === q.id || String(c.parent) === String(q.id))
      .map((c) => ({
        id: Number(c.id),
        title: c.title,
        batches: batches
          .filter((b) => String(b.parent) === String(c.id))
          .map((b) => ({
            id: Number(b.id),
            title: b.title,
            status: b.status ?? 'draft',
            start: b.start_date ?? null,
            end: b.end_date ?? null,
            cover: b.cover_key ?? null,
            subjects: Number(b.subjects ?? 0),
            students: Number(b.students ?? 0),
          })),
      })),
  }));
  if (trainerId === null) return board;
  return board
    .map((q) => ({ ...q, courses: q.courses.filter((c) => c.batches.length) }))
    .filter((q) => q.courses.length);
}

async function Content() {
  const user = await requireUser('admin', 'trainer');
  const data = await loadBoard(user.role === 'admin' ? null : user.id);
  return <Board data={data} canEdit={user.role === 'admin'} />;
}

export default function CoursesPage() {
  return (
    <Suspense fallback={<Skeleton shape="board" label="Loading courses…" />}>
      <Content />
    </Suspense>
  );
}

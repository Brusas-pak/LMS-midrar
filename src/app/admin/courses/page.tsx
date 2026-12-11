import { Suspense } from 'react';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { Board, type BoardQualification } from './Board';

export const metadata = { title: 'Course Management' };

type R = { id: string; title: string; parent: string | null; status?: string };

async function loadBoard(): Promise<BoardQualification[]> {
  const [quals, courses, batches] = await Promise.all([
    query<R>('SELECT id, title, NULL AS parent FROM qualifications WHERE NOT archived ORDER BY sort, id'),
    query<R>('SELECT id, title, qualification_id AS parent FROM courses WHERE NOT archived ORDER BY sort, id'),
    query<R>('SELECT id, title, course_id AS parent, status FROM batches WHERE NOT archived ORDER BY sort, id'),
  ]);
  return quals.map((q) => ({
    id: Number(q.id),
    title: q.title,
    courses: courses
      .filter((c) => c.parent === q.id || String(c.parent) === String(q.id))
      .map((c) => ({
        id: Number(c.id),
        title: c.title,
        batches: batches
          .filter((b) => String(b.parent) === String(c.id))
          .map((b) => ({ id: Number(b.id), title: b.title, status: b.status ?? 'draft' })),
      })),
  }));
}

async function Content() {
  const user = await requireUser('admin', 'trainer');
  const data = await loadBoard();
  return <Board data={data} canEdit={user.role === 'admin'} />;
}

export default function CoursesPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading courses…</p>}>
      <Content />
    </Suspense>
  );
}

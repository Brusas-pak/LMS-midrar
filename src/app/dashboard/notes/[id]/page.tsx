import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { NotePad } from '@/components/NotePad';
import { Skeleton } from '@/components/Skeleton';
import { StudentShell } from '@/components/StudentShell';
import { requireUser } from '@/lib/auth';
import { noteFor } from '@/lib/classNotes';
import { queryOne } from '@/lib/db';
import { formatClassTime } from '@/lib/live';

export const metadata = { title: 'Class notes' };

async function Note({ params }: PageProps<'/dashboard/notes/[id]'>) {
  const user = await requireUser('student');
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0 || !(await noteFor(user.id, id))) notFound();
  const c = await queryOne<{ title: string; course: string; start_at: Date | string | null }>(
    `SELECT a.title, c.title AS course, l.start_at FROM activities a LEFT JOIN live_classes l ON l.activity_id = a.id JOIN sections x ON x.id = a.section_id
       JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id JOIN courses c ON c.id = b.course_id WHERE a.id = $1`,
    [id]
  );
  if (!c) notFound();
  return (
    <article className="mx-auto max-w-3xl">
      <h1 className="text-xl font-bold leading-snug tracking-tight sm:text-2xl" dir="auto">{c.title}</h1>
      <p className="mb-4 mt-1 text-sm text-muted" dir="auto">{c.start_at ? `${formatClassTime(c.start_at)} · ` : ''}{c.course}</p>
      <NotePad me={user.id} id={id} className="note-page card" />
    </article>
  );
}

export default function NotePage(props: PageProps<'/dashboard/notes/[id]'>) {
  return (
    <StudentShell>
      <Link href="/dashboard/notes" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark"><ChevronLeft size={16} /> My notes</Link>
      <Suspense fallback={<Skeleton shape="form" />}>
        <Note {...props} />
      </Suspense>
    </StudentShell>
  );
}

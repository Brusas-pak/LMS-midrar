import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch } from '@/lib/access';
import { queryOne } from '@/lib/db';
import { loadActivity } from '@/lib/activityReport';
import { IdChip } from '@/components/IdChip';
import { ReportView } from './ReportView';

export const metadata = { title: 'Activity report' };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser('admin', 'trainer');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || !(await staffCanSeeBatch(user, id))) notFound();
  const batch = await queryOne<{ title: string; course: string }>(
    'SELECT b.title, c.title AS course FROM batches b JOIN courses c ON c.id = b.course_id WHERE b.id = $1 AND NOT b.archived',
    [id]
  );
  if (!batch) notFound();
  const loaded = await loadActivity(id);
  const { sessions } = loaded;
  // Trainers see names only, never students' contact details (same rule as the rest of the staff panel).
  const students = user.role === 'admin' ? loaded.students : loaded.students.map((st) => ({ ...st, email: '', phone: '' }));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  return (
    <>
      <Link href={`/admin/batches/${id}`} className="no-print mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {batch.title}
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Activity report</h1>
          <p className="text-sm text-muted">
            {batch.course} · {batch.title}: who came live, who watched the recording, who did neither.
          </p>
        </div>
        <IdChip code={`B-${id}`} className="ml-auto" />
      </div>
      <ReportView batch={{ id, title: batch.title, course: batch.course }} students={students} sessions={sessions} today={today} />
    </>
  );
}

export default function ReportPage(props: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto max-w-[1400px]">
      <Suspense fallback={<p className="text-sm text-muted">Loading the report…</p>}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}

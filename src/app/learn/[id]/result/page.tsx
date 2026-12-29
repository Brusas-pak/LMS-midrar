import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { openableBatch } from '@/lib/access';
import { batchResult, ownResultBatch } from '@/lib/results';
import { StudentShell } from '@/components/StudentShell';
import { ResultCard } from '@/components/ResultCard';
import { PrintButton } from './PrintButton';

export const metadata = { title: 'Result card' };

const longDate = (d: string | null) =>
  (d ? new Date(d) : new Date()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' });

async function Card({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  // Results often come out after the course: a student whose access has ended can still open their own card.
  const open = await openableBatch(user, id);
  const batch = open ?? (user.role === 'student' ? await ownResultBatch(user.id, id) : null);
  if (!batch) notFound();
  const r = await batchResult(id);
  const back = (
    <Link href={open ? `/learn/${id}` : '/dashboard'} className="site-only no-print mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
      <ChevronLeft size={16} /> {open ? batch.title : 'My courses'}
    </Link>
  );
  // Only the student's own card, and only once the office has released it.
  const row = r?.rows.find((x) => x.userId === user.id);
  if (!r || !r.published || !row)
    return (
      <>
        {back}
        <p className="card p-8 text-center text-sm text-muted">Your result for this course has not been announced yet.</p>
      </>
    );
  return (
    <>
      {back}
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Result card</h1>
        <PrintButton />
      </div>
      <ResultCard
        course={r.course} batch={r.batch} qualification={r.qualification} subjects={r.subjects} total={r.total}
        passPercent={r.passPercent} row={row} of={r.rows.length} date={longDate(r.publishedAt)}
      />
    </>
  );
}

export default function ResultPage(props: PageProps<'/learn/[id]/result'>) {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="result" />}>
        <Card params={props.params} />
      </Suspense>
    </StudentShell>
  );
}

import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { Reader } from '@/components/Reader';
import { Skeleton } from '@/components/Skeleton';
import { StudentShell } from '@/components/StudentShell';
import { openableActivity } from '@/lib/access';
import { requireUser } from '@/lib/auth';
import { READ_KINDS } from '@/lib/readable';

export const metadata = { title: 'Notes' };

async function Read({ params }: PageProps<'/learn/[id]/read/[aid]'>) {
  const user = await requireUser();
  const { id, aid } = await params;
  const item = await openableActivity(user, Number(aid));
  if (!item || String(item.batch_id) !== id || !READ_KINDS.includes(item.kind)) notFound();
  return (
    <>
      <Link href={`/learn/${id}?subject=${item.subject_id}`} className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark"><ChevronLeft size={16} /> Back to course</Link>
      <h1 className="mb-3 text-xl font-bold tracking-tight" dir="auto">{item.title}</h1>
      <Reader src={`/api/files/${item.id}`} kind={item.kind} title={item.title} name={item.file_name} download={item.allow_download || user.role !== 'student' ? `/api/files/${item.id}?download=1` : undefined} />
    </>
  );
}

export default function ReadPage(props: PageProps<'/learn/[id]/read/[aid]'>) {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="reader" />}>
        <Read {...props} />
      </Suspense>
    </StudentShell>
  );
}

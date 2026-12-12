import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { openableActivity } from '@/lib/access';
import { queryOne } from '@/lib/db';
import { StudentShell } from '@/components/StudentShell';
import { Player } from './Player';

export const metadata = { title: 'Watch' };

async function Watch({ params }: PageProps<'/learn/[id]/watch/[aid]'>) {
  const user = await requireUser();
  const { id, aid } = await params;
  const item = await openableActivity(user, Number(aid));
  if (!item || String(item.batch_id) !== id || (item.kind !== 'video' && item.kind !== 'audio')) notFound();
  const progress = await queryOne<{ last_position: number }>(
    'SELECT last_position FROM watch_progress WHERE user_id = $1 AND activity_id = $2',
    [user.id, item.id]
  );
  return (
    <>
      <Link href={`/learn/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Back to course
      </Link>
      <h1 className="mb-4 text-xl font-bold tracking-tight">{item.title}</h1>
      <Player
        id={Number(item.id)}
        kind={item.kind}
        src={`/api/files/${item.id}`}
        watermark={user.email}
        resumeAt={progress?.last_position ?? 0}
        track={user.role === 'student'}
      />
    </>
  );
}

export default function WatchPage(props: PageProps<'/learn/[id]/watch/[aid]'>) {
  return (
    <StudentShell>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Watch {...props} />
      </Suspense>
    </StudentShell>
  );
}

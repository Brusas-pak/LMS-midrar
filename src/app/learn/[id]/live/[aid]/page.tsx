import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { openableActivity } from '@/lib/access';
import { canJoin, classStatus, formatClassTime, getLiveClass } from '@/lib/live';
import { StudentShell } from '@/components/StudentShell';
import { LiveFrame } from './LiveFrame';

export const metadata = { title: 'Live class' };

async function Live({ params }: PageProps<'/learn/[id]/live/[aid]'>) {
  const user = await requireUser();
  const { id, aid } = await params;
  const item = await openableActivity(user, Number(aid));
  if (!item || String(item.batch_id) !== id || item.kind !== 'live') notFound();
  const live = await getLiveClass(Number(item.id));
  if (!live) notFound();
  const state = await classStatus(live.start_at, live.duration_min, live.zoom_meeting_id, live.zoom_account);
  const joinable = canJoin(state) || user.role !== 'student';

  return (
    <>
      <Link href={`/learn/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Back to course
      </Link>
      <h1 className="text-xl font-bold tracking-tight">{item.title}</h1>
      <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        {formatClassTime(live.start_at)} · {live.duration_min} min
        {state === 'live' && (
          <span className="flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-600">
            <span className="live-dot" /> LIVE NOW
          </span>
        )}
        {state === 'waiting' && (
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">Waiting for the teacher to start</span>
        )}
      </p>
      {joinable ? (
        <LiveFrame activityId={Number(item.id)} backHref={`/learn/${id}`} mustWait={user.role === 'student' && state !== 'live'} />
      ) : (
        <div className="card p-6 text-sm text-muted">
          {state === 'upcoming'
            ? 'This class has not opened yet. The Join button opens 15 minutes before the start.'
            : 'This class has ended. The recording will appear in this section when it is ready.'}
        </div>
      )}
    </>
  );
}

export default function LivePage(props: PageProps<'/learn/[id]/live/[aid]'>) {
  return (
    <StudentShell>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Live {...props} />
      </Suspense>
    </StudentShell>
  );
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import type { CurrentUser } from '@/lib/auth';
import { openableActivity } from '@/lib/access';
import { canJoin, classStatus, formatClassTime, getLiveClass, opensAt } from '@/lib/live';
import { LiveFrame } from './LiveFrame';
import { StudentLive } from './StudentLive';

/** One live class, for the student page and the staff page (each passes its own way back). */
export async function LiveView({ user, batchId, activityId, backHref, backLabel }: { user: CurrentUser; batchId: string; activityId: number; backHref: string; backLabel: string }) {
  const item = await openableActivity(user, activityId);
  if (!item || String(item.batch_id) !== batchId || item.kind !== 'live') notFound();
  const live = await getLiveClass(Number(item.id));
  if (!live) notFound();
  const state = await classStatus(live.start_at, live.duration_min, live.zoom_meeting_id, live.zoom_account);
  const joinable = canJoin(state) || user.role !== 'student';

  return (
    <>
      <Link href={backHref} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {backLabel}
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
      {joinable && user.role === 'student' ? (
        <StudentLive activityId={Number(item.id)} batchId={batchId} mustWait={state !== 'live'} />
      ) : joinable ? (
        <LiveFrame activityId={Number(item.id)} backHref={backHref} mustWait={false} />
      ) : (
        <div className="card p-6 text-sm text-muted">
          {state === 'upcoming'
            ? `This class has not opened yet. Join opens at ${formatClassTime(opensAt(live.start_at, live.lead_min))}.`
            : 'This class has ended. The recording will appear in this section when it is ready.'}
        </div>
      )}
    </>
  );
}

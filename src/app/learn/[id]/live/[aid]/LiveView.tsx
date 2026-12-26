import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, PlayCircle } from 'lucide-react';
import type { CurrentUser } from '@/lib/auth';
import { openableActivity } from '@/lib/access';
import { queryOne } from '@/lib/db';
import { canJoin, classStatus, formatClassTime, getLiveClass, opensAt } from '@/lib/live';
import { LiveFrame } from './LiveFrame';
import { Stage, type StageInfo } from './Stage';
import { StudentLive } from './StudentLive';

/** One live class, for the student page and the staff page (each passes its own way back). */
export async function LiveView({ user, batchId, activityId, backHref, backLabel }: { user: CurrentUser; batchId: string; activityId: number; backHref: string; backLabel: string }) {
  const item = await openableActivity(user, activityId);
  if (!item || String(item.batch_id) !== batchId || item.kind !== 'live') notFound();
  const live = await getLiveClass(Number(item.id));
  if (!live) notFound();
  const [state, about] = await Promise.all([
    classStatus(live.start_at, live.duration_min, live.zoom_meeting_id, live.zoom_account),
    // Names only: students never get a teacher's contact details.
    queryOne<{ course: string; batch: string; teachers: string | null }>(
      `SELECT c.title AS course, b.title AS batch,
              (SELECT string_agg(u.name, ', ' ORDER BY u.name) FROM batch_trainers t JOIN users u ON u.id = t.user_id AND u.active WHERE t.batch_id = b.id AND t.active) AS teachers
         FROM batches b JOIN courses c ON c.id = b.course_id WHERE b.id = $1`,
      [item.batch_id]
    ),
  ]);
  const student = user.role === 'student';
  const info: StageInfo = {
    title: item.title, course: about?.course ?? '', batch: about?.batch ?? '', teachers: about?.teachers ?? '',
    when: formatClassTime(live.start_at), startAt: new Date(live.start_at).toISOString(), minutes: live.duration_min, state,
  };

  return (
    <>
      <Link href={backHref} className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {backLabel}
      </Link>
      {student && canJoin(state) ? (
        <StudentLive key={state} activityId={Number(item.id)} batchId={batchId} info={info} />
      ) : !student ? (
        <LiveFrame activityId={Number(item.id)} backHref={backHref} info={info} />
      ) : state === 'upcoming' ? (
        // Counts to the moment Join opens; the page then turns into the waiting screen by itself.
        <Stage info={info}>
          <p className="max-w-sm text-sm text-white/70">Join opens at {formatClassTime(opensAt(live.start_at, live.lead_min))}. Come back then, or check your sound and microphone now.</p>
        </Stage>
      ) : (
        <Stage info={info} checks={false}>
          <p className="max-w-sm text-sm text-white/70">The recording shows in the course as soon as it is ready.</p>
          <Link href={`${backHref}?tab=recordings`} className="btn-primary px-6 py-3"><PlayCircle size={17} /> See recordings</Link>
        </Stage>
      )}
    </>
  );
}

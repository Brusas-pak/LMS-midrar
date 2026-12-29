import { cache } from 'react';
import Link from 'next/link';
import { ClassHere } from './ClassHere';
import type { CurrentUser } from '@/lib/auth';
import { myBatches, teachesSubject } from '@/lib/access';
import { query } from '@/lib/db';
import { formatClassTime } from '@/lib/live';
import { LIVE_TODAY } from '@/lib/liveToday';
import { pkTime } from '@/lib/scheduleToday';

/** The next class of this person (admins: of the institute) within a week, asked once per request. */
/** `over`: ids (with commas) of classes this page already knows have ended. */
export const nextClassOf = cache(async (userId: number, role: CurrentUser['role'], over = '') => {
  const student = role === 'student';
  const mine = student ? (await myBatches(userId)).filter((b) => b.enrollment === 'open' && b.status !== 'coming_soon').map((b) => Number(b.id)) : null;
  if (mine && !mine.length) return null;
  const [c] = await query<{ id: string; batch_id: string; title: string; batch: string; start_at: Date | string; opens_at: Date | string | null; now: boolean; today: boolean }>(
    `SELECT a.id, s.batch_id, a.title, b.title AS batch, l.start_at, CASE WHEN l.start_at > now() THEN l.start_at - make_interval(mins => COALESCE(l.lead_min, 15)) END AS opens_at, (l.start_at <= now()) AS now, (${LIVE_TODAY}) AS today
       FROM live_classes l JOIN activities a ON a.id = l.activity_id AND NOT a.archived AND ($3::boolean IS FALSE OR a.visible)
       JOIN sections x ON x.id = a.section_id AND NOT x.archived
       JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
       JOIN batches b ON b.id = s.batch_id AND NOT b.archived
      WHERE l.start_at + l.duration_min * interval '1 minute' > now() AND l.start_at < now() + interval '7 days'
        -- Not one the teacher has already ended before its planned time.
        AND NOT COALESCE(l.on_air_at >= l.start_at AND (l.host_left_at >= l.host_seen_at OR l.on_air_at < now() - interval '2 minutes'), false)
        AND NOT a.id::text = ANY(string_to_array($4::text, ','))
        AND ($1::bigint[] IS NULL OR b.id = ANY($1::bigint[]))
        AND ($2::bigint IS NULL OR ${teachesSubject('$2')})
      ORDER BY l.start_at, a.id LIMIT 1`,
    [mine, role === 'trainer' ? userId : null, student, over]
  );
  return c ?? null;
});

/** The next class, at the bottom of the menu. Nothing when none is coming in a week. */
export async function NextClass({ user }: { user: CurrentUser }) {
  const student = user.role === 'student';
  const c = await nextClassOf(user.id, user.role);
  if (!c) return null;
  return (
    <div className="rounded-2xl bg-white/[0.07] p-4 text-white">
      <p className="text-xs text-white/65">{c.now ? 'Class time now' : 'Next class'}</p>
      <p className="mt-0.5 truncate text-sm font-semibold" dir="auto">{c.title}</p>
      <p className="truncate text-xs text-white/65">{c.batch}</p>
      <p className="text-xs text-white/65">{formatClassTime(c.start_at)}</p>
      {c.opens_at && <p className="text-xs font-semibold text-white/85">Link opens at {pkTime(c.opens_at)}</p>}
      <ClassHere id={c.id} className="mt-3">
      <Link href={student ? (c.today ? `/learn/${c.batch_id}/live/${c.id}` : `/learn/${c.batch_id}?tab=live`) : `/admin/batches/${c.batch_id}/live/${c.id}`} className="btn-primary mt-3 w-full">
        {c.today ? 'Open class' : 'See class'}
      </Link>
      </ClassHere>
    </div>
  );
}

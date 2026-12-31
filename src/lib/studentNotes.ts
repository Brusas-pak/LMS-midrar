import 'server-only';
import { query } from '@/lib/db';

export type ExamNote = { id: number; title: string; batchId: number; batch: string; subject: string; opensAt: string; closesAt: string; open: boolean };

/**
 * Exams a student should hear about in these batches: open now and not yet taken, or opening in the next 7 days.
 * Only visible exams in live sections; the batch ids must already be the student's open batches.
 */
export async function examsToTake(userId: number, batchIds: number[]): Promise<ExamNote[]> {
  if (!batchIds.length) return [];
  const rows = await query<{ id: string; title: string; batch_id: string; batch: string; subject: string; opens_at: Date; closes_at: Date; open: boolean }>(
    `SELECT a.id, a.title, s.batch_id, b.title AS batch, s.title AS subject, e.opens_at, e.closes_at, (e.opens_at <= now()) AS open
       FROM activities a
       JOIN exams e ON e.activity_id = a.id
       JOIN sections x ON x.id = a.section_id AND NOT x.archived
       JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
       JOIN batches b ON b.id = s.batch_id
      WHERE s.batch_id = ANY($1::bigint[]) AND a.kind = 'exam' AND a.visible AND NOT a.archived
        AND e.closes_at > now() AND e.opens_at < now() + interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM exam_attempts t WHERE t.activity_id = a.id AND t.user_id = $2 AND t.submitted_at IS NOT NULL)
      ORDER BY e.opens_at, a.id LIMIT 10`,
    [batchIds, userId]
  );
  return rows.map((r) => ({
    id: Number(r.id), title: r.title, batchId: Number(r.batch_id), batch: r.batch, subject: r.subject,
    opensAt: new Date(r.opens_at).toISOString(), closesAt: new Date(r.closes_at).toISOString(), open: r.open,
  }));
}

/** Exams whose written answers a teacher marked in the last 7 days (latest attempt per exam). */
export async function markedExams(userId: number) {
  return query<{ activity_id: string; title: string; batch_id: string; score: number; total: number }>(
    `SELECT DISTINCT ON (t.activity_id) t.activity_id, a.title, s.batch_id, t.score, t.total
       FROM exam_attempts t
       JOIN activities a ON a.id = t.activity_id AND a.visible AND NOT a.archived
       JOIN sections x ON x.id = a.section_id AND NOT x.archived
       JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
      WHERE t.user_id = $1 AND NOT t.needs_marking AND t.marked_at > now() - interval '7 days'
      ORDER BY t.activity_id, t.marked_at DESC LIMIT 5`,
    [userId]
  );
}

/** Results released in the last 30 days for batches this student is enrolled in. */
export async function newResults(userId: number) {
  return query<{ batch_id: string; batch: string; course: string }>(
    `SELECT r.batch_id, b.title AS batch, c.title AS course
       FROM batch_results r
       JOIN enrollments en ON en.batch_id = r.batch_id AND en.user_id = $1 AND en.status = 'allowed'
       JOIN batches b ON b.id = r.batch_id
       JOIN courses c ON c.id = b.course_id
      WHERE r.published AND r.published_at > now() - interval '30 days'
      ORDER BY r.published_at DESC LIMIT 3`,
    [userId]
  );
}

/** "Tue 24 Dec, 3:30 pm" in Pakistan time. */
export const pkTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Karachi' });

export type LorNote = { key: string; title: string; text: string; cta: string; batchId: number };

/** One reminder for each LoR step: viva time, being checked, approved, not approved (while it can be disputed), dispute answered. */
export async function lorNotes(userId: number): Promise<{ notes: LorNote[]; batches: number[] }> {
  const { myLors, vivaOpen } = await import('@/lib/lor');
  const mine = await myLors(userId);
  const now = Date.now();
  const recent = (iso: string, days: number) => now - new Date(iso).getTime() < days * 86400_000;
  const notes: LorNote[] = [];
  for (const r of mine) {
    // Every step, and a viva at a new time, is a reminder of its own (not "read already" because the last one was).
    const base = { key: `lor${r.id}-${Math.floor(new Date(r.updatedAt).getTime() / 1000)}`, text: `Letter of Recommendation · ${r.course}`, batchId: r.batchId };
    if (r.status === 'viva' && r.vivaAt) {
      const open = vivaOpen(r.vivaAt, r.vivaMin, now);
      const past = now > new Date(r.vivaAt).getTime() + ((r.vivaMin ?? 15) + 30) * 60_000;
      if (past) notes.push({ ...base, key: `${base.key}-past`, title: r.vivaMissedAt ? 'New LoR viva time asked' : 'Missed your LoR viva?', cta: r.vivaMissedAt ? 'See status' : 'Ask for a new time' });
      else notes.push({ ...base, ...(open ? { key: `${base.key}-open` } : {}), title: open && now >= new Date(r.vivaAt).getTime() ? 'Your LoR viva is now' : `LoR viva · ${pkTime(r.vivaAt)}`, cta: open ? 'Join viva' : 'See details' });
    } else if (r.status === 'pending' && recent(r.updatedAt, 30)) {
      notes.push({ ...base, title: r.dispute?.status === 'accepted' ? 'LoR being checked again' : 'LoR request being checked', cta: 'See status' });
    } else if (r.letter && r.letter.left > 0) {
      notes.push({ ...base, title: 'Your signed LoR is ready', cta: 'Download letter' });
    } else if (r.status === 'approved' && !r.letter && recent(r.updatedAt, 30)) {
      notes.push({ ...base, title: 'Your LoR is approved', cta: 'See details' });
    } else if (r.status === 'rejected' && r.dispute && r.dispute.status !== 'open' && recent(r.updatedAt, 14)) {
      notes.push({ ...base, title: 'Answer to your LoR dispute', cta: 'Read the answer' });
    } else if (r.status === 'rejected' && r.dispute?.status === 'open') {
      notes.push({ ...base, title: 'LoR: your request to check again is with us', cta: 'See status' });
    } else if (r.status === 'rejected' && r.disputeUntil) {
      notes.push({ ...base, title: 'LoR not approved', cta: 'See why' });
    }
  }
  return { notes: notes.slice(0, 3), batches: mine.filter((r) => r.status !== 'withdrawn').map((r) => r.batchId) };
}

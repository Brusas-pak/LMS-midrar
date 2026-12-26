'use server';

import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { hit } from '@/lib/rateLimit';
import { tellStudents } from '@/lib/studentUpdates';
import type { ActionResult } from './courses';

/** Student: write or change their review of a course they are enrolled in. Any change waits for approval again. */
export async function saveMyReview(batchId: number, rating: number, text: string): Promise<ActionResult> {
  const user = await requireUser('student');
  const v = await hit('review', user.id);
  if (!v.ok) return { ok: false, error: 'Too many changes. Try again in an hour.' };
  const bid = Math.trunc(Number(batchId)) || 0;
  const stars = Math.round(Number(rating));
  const body = String(text ?? '').trim().replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n');
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { ok: false, error: 'Choose 1 to 5 stars.' };
  if (body.length < 20 || body.length > 1200) return { ok: false, error: 'Write 20 to 1200 characters.' };
  const enrolled = await queryOne(
    `SELECT 1 FROM enrollments e JOIN batches b ON b.id = e.batch_id AND NOT b.archived
      WHERE e.user_id = $1 AND e.batch_id = $2 AND e.status = 'allowed'`,
    [user.id, bid]
  );
  if (!enrolled) return { ok: false, error: 'You can review only your own courses.' };
  const row = await queryOne<{ id: string }>(
    `INSERT INTO course_reviews (user_id, batch_id, rating, body) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, batch_id) DO UPDATE SET rating = EXCLUDED.rating, body = EXCLUDED.body,
            status = 'pending', reviewed_by = NULL, updated_at = now()
     RETURNING id`,
    [user.id, bid, stars, body]
  );
  const id = Number(row!.id);
  await audit(user.id, 'update', 'course_review', id, { batchId: bid, rating: stars });
  revalidatePath('/dashboard/review');
  revalidatePath('/admin/website');
  revalidatePath('/');
  return { ok: true, id };
}

/** Student: take the video off their review (the text stays). */
export async function removeMyReviewVideo(reviewId: number): Promise<ActionResult> {
  const user = await requireUser('student');
  const row = await queryOne<{ id: string }>(
    `UPDATE course_reviews SET video_key = NULL, video_mime = NULL, video_size = NULL, original_video_key = NULL, edited_by = NULL, updated_at = now()
      WHERE id = $1 AND user_id = $2 RETURNING id`,
    [Math.trunc(Number(reviewId)) || 0, user.id]
  );
  if (!row) return { ok: false, error: 'Review not found.' };
  await audit(user.id, 'update', 'course_review', Number(row.id), { video: 'removed' });
  revalidatePath('/dashboard/review');
  revalidatePath('/admin/website');
  revalidatePath('/');
  return { ok: true };
}

/** Admin: show a review on the website, or hide it. Nothing is deleted. */
export async function setReviewStatus(reviewId: number, status: 'approved' | 'hidden'): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (status !== 'approved' && status !== 'hidden') return { ok: false, error: 'Unknown choice.' };
  const row = await queryOne<{ id: string; user_id: string | null; was: string }>(
    `WITH o AS (SELECT id, status FROM course_reviews WHERE id = $1 FOR UPDATE)
     UPDATE course_reviews r SET status = $2, reviewed_by = $3 FROM o WHERE r.id = o.id RETURNING r.id, r.user_id, o.status AS was`,
    [Math.trunc(Number(reviewId)) || 0, status, admin.id]
  );
  if (!row) return { ok: false, error: 'Review not found. Reload the page.' };
  await audit(admin.id, status === 'approved' ? 'approve' : 'hide', 'course_review', Number(row.id), {});
  if (status === 'approved' && row.was !== 'approved' && row.user_id) await tellStudents([Number(row.user_id)], { about: `review-${row.id}`, cat: 'help', title: 'Your review is on the website', body: 'Thank you for sharing your experience.', url: '/dashboard/review' });
  revalidatePath('/admin/website');
  revalidatePath('/');
  return { ok: true };
}

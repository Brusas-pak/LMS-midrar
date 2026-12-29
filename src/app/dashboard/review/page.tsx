import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { StudentShell } from '@/components/StudentShell';
import { ReviewForm, type MyReview } from './ReviewForm';

export const metadata = { title: 'Share your experience' };

async function List() {
  const user = await requireUser('student');
  const rows = await query<{
    batch_id: string; course: string; title: string; id: string | null; rating: number | null; body: string | null; status: string | null; has_video: boolean;
  }>(
    `SELECT b.id AS batch_id, c.title AS course, b.title, r.id, r.rating, r.body, r.status, (r.video_key IS NOT NULL) AS has_video
       FROM enrollments e
       JOIN batches b ON b.id = e.batch_id AND NOT b.archived
       JOIN courses c ON c.id = b.course_id
       LEFT JOIN course_reviews r ON r.user_id = e.user_id AND r.batch_id = b.id
      WHERE e.user_id = $1 AND e.status = 'allowed'
      ORDER BY e.created_at DESC`,
    [user.id]
  );
  if (!rows.length) return <p className="card mt-6 p-6 text-sm text-muted">Once you are enrolled in a course, you can review it here.</p>;
  return (
    <div className="mt-6 space-y-5">
      {rows.map((r) => {
        const mine: MyReview | null = r.id
          ? { id: Number(r.id), rating: Number(r.rating), body: r.body ?? '', status: r.status as MyReview['status'], hasVideo: r.has_video }
          : null;
        return <ReviewForm key={r.batch_id} batchId={Number(r.batch_id)} course={r.course} batch={r.title} initial={mine} />;
      })}
    </div>
  );
}

export default function ReviewPage() {
  return (
    <StudentShell>
      <h1 className="site-only text-2xl font-bold tracking-tight">Share your experience</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        How was your course? Your words, and a short video if you like, can help others start learning. After the office approves it,
        your review appears on our website with your first name only.
      </p>
      <Suspense fallback={<div className="mt-6"><Skeleton shape="stack" /></div>}>
        <List />
      </Suspense>
    </StudentShell>
  );
}

import 'server-only';
import { query } from '@/lib/db';

export type PublicReview = { id: number; name: string; course: string; rating: number; body: string; hasVideo: boolean };

/** "Aisha Shahid" → "Aisha S." so a full name never goes on the public site. */
export function shortName(full: string) {
  const parts = String(full ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Student';
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)![0].toUpperCase()}.` : parts[0];
}

/** Approved reviews for the home page, newest first. Only short names and the course leave the server. */
export async function approvedReviews(limit = 12): Promise<PublicReview[]> {
  const rows = await query<{ id: string; name: string; course: string; rating: number; body: string; video_key: string | null }>(
    `SELECT r.id, u.name, c.title AS course, r.rating, r.body, r.video_key
       FROM course_reviews r JOIN users u ON u.id = r.user_id
       JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
      WHERE r.status = 'approved' AND u.active
      ORDER BY (r.video_key IS NOT NULL) DESC, r.updated_at DESC LIMIT $1`,
    [limit]
  );
  return rows.map((r) => ({ id: Number(r.id), name: shortName(r.name), course: r.course, rating: Number(r.rating), body: r.body, hasVideo: Boolean(r.video_key) }));
}

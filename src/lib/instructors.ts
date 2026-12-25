import 'server-only';
import { query } from '@/lib/db';

export type PublicInstructor = { id: number; name: string; title: string; qualifications: string; bio: string; hasPhoto: boolean; courses: string[] };

/** Instructors switched on in Website settings; with batchId, only the teachers ticked in that batch (through their trainer login). */
export async function publicInstructors(batchId?: number): Promise<PublicInstructor[]> {
  const rows = await query<{ id: string; name: string; title: string; qualifications: string; bio: string; has_photo: boolean; courses: string[] | null }>(
    `SELECT i.id, i.name, i.title, i.qualifications, i.bio, i.image_key IS NOT NULL AS has_photo,
            (SELECT array_agg(c.title ORDER BY c.sort, c.id) FROM instructor_courses ic JOIN courses c ON c.id = ic.course_id
              WHERE ic.instructor_id = i.id AND ic.active AND NOT c.archived) AS courses
       FROM instructors i
      WHERE i.visible AND NOT i.archived
        AND ($1::bigint IS NULL OR EXISTS (SELECT 1 FROM batch_trainers t WHERE t.batch_id = $1 AND t.user_id = i.user_id AND t.active))
      ORDER BY i.sort, i.id LIMIT 40`,
    [batchId ?? null]
  );
  return rows.map((r) => ({
    id: Number(r.id), name: r.name, title: r.title, qualifications: r.qualifications, bio: r.bio, hasPhoto: r.has_photo, courses: [...new Set(r.courses ?? [])], // a diploma is one course per semester, all with one name
  }));
}

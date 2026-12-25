import 'server-only';
import { query, queryOne } from '@/lib/db';

/**
 * SQL: this item is a demo that visitors may open without an account. An admin marked it, it is shown to students,
 * and its batch is on the public site now. Hiding the item or unpublishing the batch closes the demo at once.
 */
const PUBLIC_DEMO = `a.is_demo AND a.visible AND NOT a.archived AND a.kind NOT IN ('live', 'exam')
  AND NOT x.archived AND NOT s.archived AND NOT b.archived AND NOT c.archived AND NOT q.archived
  AND b.status IN ('published', 'coming_soon')`;
const FROM = `FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
  JOIN batches b ON b.id = s.batch_id JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id`;

export type Demo = { id: number; kind: string; title: string; subject: string; url: string | null };

export async function publicDemos(batchId: number): Promise<Demo[]> {
  const rows = await query<{ id: string; kind: string; title: string; subject: string; url: string | null }>(
    `SELECT a.id, a.kind, a.title, s.title AS subject, CASE WHEN a.kind = 'link' THEN a.url END AS url
       ${FROM} WHERE b.id = $1 AND ${PUBLIC_DEMO} ORDER BY s.sort, s.id, x.sort, x.id, a.sort, a.id LIMIT 12`,
    [batchId]
  );
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

export async function publicDemoFile(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return queryOne<{ file_key: string; file_name: string | null; mime: string | null }>(
    `SELECT a.file_key, a.file_name, a.mime ${FROM} WHERE a.id = $1 AND a.file_key IS NOT NULL AND ${PUBLIC_DEMO}`,
    [id]
  );
}

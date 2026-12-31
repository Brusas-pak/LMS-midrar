import 'server-only';
import { OPEN_ROW } from './access';
import { query, queryOne } from './db';

/**
 * A student's own notes of live classes. Every query here takes the signed-in student's id: nobody else, staff
 * included, has a way to read them in the LMS.
 */
export const NOTE_MAX = 20_000;

export type NoteRow = { body: string; rev: number };

export const myNote = (userId: number, classId: number) =>
  queryOne<NoteRow>('SELECT body, rev FROM class_notes WHERE user_id = $1 AND activity_id = $2', [userId, classId]);

/** May this student begin notes for the class? A live class of a course that is open to them. Notes already begun stay theirs. */
const mayBegin = (userId: number, classId: number) =>
  queryOne(
    `SELECT 1 FROM activities a JOIN sections x ON x.id = a.section_id AND NOT x.archived JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
       JOIN batches b ON b.id = s.batch_id JOIN enrollments e ON e.batch_id = b.id AND e.user_id = $1
      WHERE a.id = $2 AND a.kind = 'live' AND a.visible AND NOT a.archived AND ${OPEN_ROW}`,
    [userId, classId]
  );

export async function noteFor(userId: number, classId: number): Promise<NoteRow | null> {
  return (await myNote(userId, classId)) ?? ((await mayBegin(userId, classId)) ? { body: '', rev: 0 } : null);
}

/**
 * Saves the text when `rev` is still the newest. Otherwise (written on another phone meanwhile) nothing is changed and
 * the newest text comes back, so the writer's page can put both together. null = not a class of this student.
 */
export async function saveNote(userId: number, classId: number, body: string, rev: number): Promise<{ saved: boolean; row: NoteRow } | null> {
  const old = await noteFor(userId, classId);
  if (!old) return null;
  if (old.body === body) return { saved: true, row: old };
  const row = rev === 0
    ? await queryOne<NoteRow>('INSERT INTO class_notes (user_id, activity_id, body) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING body, rev', [userId, classId, body])
    : await queryOne<NoteRow>('UPDATE class_notes SET body = $3, rev = rev + 1, updated_at = now() WHERE user_id = $1 AND activity_id = $2 AND rev = $4 RETURNING body, rev', [userId, classId, body, rev]);
  if (row) return { saved: true, row };
  return { saved: false, row: (await myNote(userId, classId)) ?? old };
}

export type MyNote = { id: number; title: string; course: string; batchId: number; at: Date | string; body: string };

/** This student's notes, newest class first; of one batch when given. */
export async function myNotes(userId: number, batchId?: number): Promise<MyNote[]> {
  const rows = await query<{ id: string; title: string; course: string; batch_id: string; at: Date | string; body: string }>(
    `SELECT a.id, a.title, c.title AS course, b.id AS batch_id, COALESCE(l.start_at, n.created_at) AS at, left(n.body, 300) AS body
       FROM class_notes n JOIN activities a ON a.id = n.activity_id LEFT JOIN live_classes l ON l.activity_id = a.id
       JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id JOIN batches b ON b.id = s.batch_id JOIN courses c ON c.id = b.course_id
      WHERE n.user_id = $1 AND n.body ~ '\\S' AND ($2::bigint IS NULL OR b.id = $2)
      ORDER BY at DESC, a.id DESC LIMIT 500`,
    [userId, batchId ?? null]
  );
  return rows.map((r) => ({ id: Number(r.id), title: r.title, course: r.course, batchId: Number(r.batch_id), at: r.at, body: r.body }));
}

export const notesIn = async (userId: number, batchId: number) =>
  Number((await queryOne<{ n: string }>(
    `SELECT count(*) AS n FROM class_notes n JOIN activities a ON a.id = n.activity_id JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
      WHERE n.user_id = $1 AND s.batch_id = $2 AND n.body ~ '\\S'`, [userId, batchId]))?.n ?? 0);

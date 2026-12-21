'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';

/** Lists that can be put in order by dragging. Table and parent column are a fixed list, never from input. */
const LISTS = {
  qualification: { table: 'qualifications', parent: null },
  course: { table: 'courses', parent: 'qualification_id' },
  batch: { table: 'batches', parent: 'course_id' },
  subject: { table: 'subjects', parent: 'batch_id' },
  section: { table: 'sections', parent: 'subject_id' },
  activity: { table: 'activities', parent: 'section_id' },
} as const;
export type ListKind = keyof typeof LISTS;

/** Saves a new order. ids must be exactly the current (not archived) children of the parent, nothing more or less. */
export async function reorder(kind: ListKind, parentId: number | null, ids: number[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireUser('admin');
  if (typeof kind !== 'string' || !Object.hasOwn(LISTS, kind)) return { ok: false, error: 'Unknown list.' };
  const L = LISTS[kind];
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every((n) => Number.isInteger(n) && n > 0)) return { ok: false, error: 'Bad order.' };
  const current = L.parent
    ? await query<{ id: string }>(`SELECT id FROM ${L.table} WHERE ${L.parent} = $1 AND NOT archived`, [parentId])
    : await query<{ id: string }>(`SELECT id FROM ${L.table} WHERE NOT archived`);
  const have = new Set(current.map((r) => Number(r.id)));
  if (have.size !== ids.length || new Set(ids).size !== ids.length || !ids.every((n) => have.has(n))) {
    return { ok: false, error: 'The list changed meanwhile. Reload the page and try again.' };
  }
  for (let k = 0; k < ids.length; k++) await query(`UPDATE ${L.table} SET sort = $2 WHERE id = $1`, [ids[k], k]);
  await audit(admin.id, 'reorder', kind, parentId, { count: ids.length });
  revalidatePath('/admin', 'layout');
  revalidatePath('/learn', 'layout');
  revalidatePath('/');
  return { ok: true };
}

/**
 * Copies a whole section with its items into a subject (any batch). Files are not duplicated: the copy
 * points at the same stored file. Exams come with their questions but start hidden. Live classes are
 * left out (each needs its own Zoom meeting).
 */
export async function copySection(sectionId: number, subjectId: number): Promise<{ ok: true; id: number; copied: number; skipped: number } | { ok: false; error: string }> {
  const admin = await requireUser('admin');
  const src = await queryOne<{ title: string; subject_id: string }>('SELECT title, subject_id FROM sections WHERE id = $1 AND NOT archived', [sectionId]);
  if (!src) return { ok: false, error: 'The copied section no longer exists.' };
  const target = await queryOne<{ batch_id: string }>(
    `SELECT s.batch_id FROM subjects s JOIN batches b ON b.id = s.batch_id AND NOT b.archived WHERE s.id = $1 AND NOT s.archived`,
    [subjectId]
  );
  if (!target) return { ok: false, error: 'Subject not found.' };
  const items = await query<{ id: string; kind: string; title: string; file_key: string | null; file_name: string | null; mime: string | null; size_bytes: string | null; url: string | null; allow_download: boolean; visible: boolean }>(
    `SELECT id, kind, title, file_key, file_name, mime, size_bytes, url, allow_download, visible
       FROM activities WHERE section_id = $1 AND NOT archived ORDER BY sort, id LIMIT 500`,
    [sectionId]
  );

  const title = (Number(src.subject_id) === subjectId ? `${src.title} (copy)` : src.title).slice(0, 150);
  const sec = await queryOne<{ id: string }>(
    `INSERT INTO sections (subject_id, title, sort) VALUES ($1, $2, COALESCE((SELECT MAX(sort) + 1 FROM sections WHERE subject_id = $1), 0)) RETURNING id`,
    [subjectId, title]
  );
  const newSection = Number(sec!.id);
  let copied = 0;
  let skipped = 0;
  for (const [i, it] of items.entries()) {
    if (it.kind === 'live') {
      skipped++;
      continue;
    }
    const isExam = it.kind === 'exam';
    const row = await queryOne<{ id: string }>(
      `INSERT INTO activities (section_id, kind, title, file_key, file_name, mime, size_bytes, url, allow_download, visible, sort, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [newSection, it.kind, it.title, it.file_key, it.file_name, it.mime, it.size_bytes, it.url, it.allow_download, isExam ? false : it.visible, i, admin.id]
    );
    const newId = Number(row!.id);
    if (isExam) {
      await query(
        `INSERT INTO exams (activity_id, opens_at, closes_at, duration_min, pass_percent, max_attempts, show_answers, shuffle)
         SELECT $2, opens_at, closes_at, duration_min, pass_percent, max_attempts, show_answers, shuffle FROM exams WHERE activity_id = $1`,
        [it.id, newId]
      );
      await query(
        `INSERT INTO exam_questions (activity_id, kind, prompt, options, correct, marks, sort, prompt_tr, options_tr, style)
         SELECT $2, kind, prompt, options, correct, marks, sort, prompt_tr, options_tr, style FROM exam_questions WHERE activity_id = $1 AND NOT archived`,
        [it.id, newId]
      );
    }
    copied++;
  }
  await audit(admin.id, 'copy', 'section', newSection, { from: sectionId, toSubject: subjectId, copied, skipped });
  revalidatePath(`/admin/batches/${target.batch_id}`);
  revalidatePath(`/learn/${target.batch_id}`);
  return { ok: true, id: newSection, copied, skipped };
}

/**
 * Copies one item into a section (any batch), at the end. Same rules as copying a section: a file points at
 * the same stored file, an exam comes with its questions but hidden, and a live class cannot be copied.
 */
export async function copyActivity(activityId: number, sectionId: number): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const admin = await requireUser('admin');
  const it = await queryOne<{ id: string; kind: string; title: string; section_id: string; file_key: string | null; file_name: string | null; mime: string | null; size_bytes: string | null; url: string | null; allow_download: boolean; visible: boolean }>(
    `SELECT id, kind, title, section_id, file_key, file_name, mime, size_bytes, url, allow_download, visible
       FROM activities WHERE id = $1 AND NOT archived`,
    [activityId]
  );
  if (!it) return { ok: false, error: 'The copied item no longer exists.' };
  if (it.kind === 'live') return { ok: false, error: 'A live class cannot be copied: each needs its own Zoom meeting. Schedule a new one.' };
  const target = await queryOne<{ batch_id: string }>(
    `SELECT s.batch_id FROM sections x JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
       JOIN batches b ON b.id = s.batch_id AND NOT b.archived
      WHERE x.id = $1 AND NOT x.archived`,
    [sectionId]
  );
  if (!target) return { ok: false, error: 'Section not found.' };
  const isExam = it.kind === 'exam';
  const title = (Number(it.section_id) === sectionId ? `${it.title} (copy)` : it.title).slice(0, 150);
  const row = await queryOne<{ id: string }>(
    `INSERT INTO activities (section_id, kind, title, file_key, file_name, mime, size_bytes, url, allow_download, visible, sort, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE((SELECT MAX(sort) + 1 FROM activities WHERE section_id = $1), 0), $11) RETURNING id`,
    [sectionId, it.kind, title, it.file_key, it.file_name, it.mime, it.size_bytes, it.url, it.allow_download, isExam ? false : it.visible, admin.id]
  );
  const newId = Number(row!.id);
  if (isExam) {
    await query(
      `INSERT INTO exams (activity_id, opens_at, closes_at, duration_min, pass_percent, max_attempts, show_answers, shuffle)
       SELECT $2, opens_at, closes_at, duration_min, pass_percent, max_attempts, show_answers, shuffle FROM exams WHERE activity_id = $1`,
      [it.id, newId]
    );
    await query(
      `INSERT INTO exam_questions (activity_id, kind, prompt, options, correct, marks, sort, prompt_tr, options_tr, style)
       SELECT $2, kind, prompt, options, correct, marks, sort, prompt_tr, options_tr, style FROM exam_questions WHERE activity_id = $1 AND NOT archived`,
      [it.id, newId]
    );
  }
  await audit(admin.id, 'copy', 'activity', newId, { from: activityId, toSection: sectionId });
  revalidatePath(`/admin/batches/${target.batch_id}`);
  revalidatePath(`/learn/${target.batch_id}`);
  return { ok: true, id: newId };
}

import { query, queryOne } from '@/lib/db';

/**
 * A batch's result, worked out from the exams inside each subject (same rules as the old Exam Portal):
 * - a subject's marks = all its exams added up, each exam counted by the student's best submitted attempt;
 * - a subject is passed at pass_percent (33% by default) of its marks;
 * - position goes by total marks, and students with the same total share a position (1, 1, 3 …).
 */
import { DEFAULT_PASS, gradeOf, round1, type BatchResult, type ResultRow, type ResultSubject } from './resultShared';

export * from './resultShared';

/** `only`: just these subjects count (a teacher's own); null = the whole batch. */
export async function batchResult(batchId: number, only: number[] | null = null): Promise<BatchResult | null> {
  const b = await queryOne<{ title: string; course: string; qualification: string; pass_percent: number | null; published: boolean | null; published_at: string | null }>(
    `SELECT b.title, c.title AS course, q.title AS qualification, r.pass_percent, r.published, r.published_at::text AS published_at
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
       LEFT JOIN batch_results r ON r.batch_id = b.id
      WHERE b.id = $1 AND NOT b.archived`,
    [batchId]
  );
  if (!b) return null;
  const passPercent = b.pass_percent ?? DEFAULT_PASS;

  // Every exam of the batch with its subject and its full marks today.
  const exams = await query<{ activity_id: string; subject_id: string; subject: string; sort: number; marks: string }>(
    `SELECT a.id AS activity_id, s.id AS subject_id, s.title AS subject, s.sort,
            COALESCE((SELECT SUM(q.marks) FROM exam_questions q WHERE q.activity_id = a.id AND NOT q.archived), 0) AS marks
       FROM activities a
       JOIN exams e ON e.activity_id = a.id
       JOIN sections sec ON sec.id = a.section_id AND NOT sec.archived
       JOIN subjects s ON s.id = sec.subject_id AND NOT s.archived
      WHERE s.batch_id = $1 AND a.kind = 'exam' AND NOT a.archived AND ($2::bigint[] IS NULL OR s.id = ANY($2::bigint[]))
      ORDER BY s.sort, s.id`,
    [batchId, only]
  );
  const subjectMap = new Map<number, ResultSubject>();
  const examSubject = new Map<number, { subjectId: number; marks: number }>();
  for (const e of exams) {
    const marks = Number(e.marks);
    if (marks <= 0) continue;
    const sid = Number(e.subject_id);
    const s = subjectMap.get(sid) ?? { id: sid, title: e.subject, total: 0, passing: 0 };
    s.total += marks;
    subjectMap.set(sid, s);
    examSubject.set(Number(e.activity_id), { subjectId: sid, marks });
  }
  const subjects = [...subjectMap.values()].map((s) => ({ ...s, passing: Math.ceil((s.total * passPercent) / 100) }));
  const total = subjects.reduce((n, s) => n + s.total, 0);

  const students = await query<{ id: string; name: string; email: string }>(
    `SELECT u.id, u.name, u.email FROM enrollments en JOIN users u ON u.id = en.user_id
      WHERE en.batch_id = $1 AND u.role = 'student' ORDER BY u.name`,
    [batchId]
  );

  // Best submitted attempt per student per exam.
  const best = examSubject.size
    ? await query<{ user_id: string; activity_id: string; score: number; total: number }>(
        `SELECT DISTINCT ON (user_id, activity_id) user_id, activity_id, score, total
           FROM exam_attempts
          WHERE activity_id = ANY($1::bigint[]) AND submitted_at IS NOT NULL AND score IS NOT NULL AND NOT needs_marking
          ORDER BY user_id, activity_id, score DESC`,
        [[...examSubject.keys()]]
      )
    : [];
  const got = new Map<string, number>(); // "user:subject" → marks
  for (const a of best) {
    const ex = examSubject.get(Number(a.activity_id));
    if (!ex) continue;
    // If questions changed after the attempt, scale its score to today's full marks.
    const score = a.total > 0 ? (a.score * ex.marks) / a.total : 0;
    const k = `${a.user_id}:${ex.subjectId}`;
    got.set(k, (got.get(k) ?? 0) + score);
  }

  const rows: ResultRow[] = students.map((st) => {
    const marks: Record<number, number | null> = {};
    let obtained = 0;
    const failed: number[] = [];
    for (const s of subjects) {
      const v = got.get(`${st.id}:${s.id}`);
      marks[s.id] = v === undefined ? null : round1(v);
      obtained += v ?? 0;
      if ((v ?? 0) < s.passing) failed.push(s.id);
    }
    obtained = round1(obtained);
    const percent = total > 0 ? round1((obtained / total) * 100) : 0;
    const passed = subjects.length > 0 && failed.length === 0;
    return { userId: Number(st.id), name: st.name, email: st.email, marks, obtained, percent, failed, passed, position: 0, grade: gradeOf(percent, passed) };
  });

  // Position: how many have more marks, plus one.
  const sorted = [...rows].sort((a, b) => b.obtained - a.obtained);
  for (const r of rows) r.position = sorted.filter((o) => o.obtained > r.obtained).length + 1;
  rows.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));

  return {
    batchId,
    batch: b.title,
    course: b.course,
    qualification: b.qualification,
    passPercent,
    published: Boolean(b.published),
    publishedAt: b.published_at,
    subjects,
    total,
    rows,
  };
}

/** The batch, when its result is released and this student was enrolled in it (blocked students get nothing). */
export async function ownResultBatch(userId: number, batchId: number) {
  if (!Number.isInteger(batchId)) return null;
  return queryOne<{ title: string }>(
    `SELECT b.title FROM batches b
       JOIN batch_results r ON r.batch_id = b.id AND r.published
       JOIN enrollments e ON e.batch_id = b.id AND e.user_id = $1 AND e.status = 'allowed'
      WHERE b.id = $2`,
    [userId, batchId]
  );
}

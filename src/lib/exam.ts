import 'server-only';
import { query, queryOne } from '@/lib/db';

/** Answers saved after the deadline are refused; this small grace covers a slow network on the last click. */
export const GRACE_MS = 15_000;

export type Exam = {
  activity_id: string;
  opens_at: Date | string;
  closes_at: Date | string;
  duration_min: number;
  pass_percent: number;
  max_attempts: number;
  show_answers: boolean;
  shuffle: boolean;
};

export type Attempt = {
  id: string;
  user_id: string;
  activity_id: string;
  attempt_no: number;
  started_at: Date | string;
  deadline: Date | string;
  submitted_at: Date | string | null;
  auto_closed: boolean;
  answers: Record<string, number[] | string>;
  written: Record<string, number>;
  needs_marking: boolean;
  marked_at: Date | string | null;
  question_ids: number[];
  score: number | null;
  total: number | null;
};

export type Question = {
  id: string;
  kind: 'single' | 'multi' | 'truefalse' | 'short' | 'long';
  prompt: string;
  options: string[];
  correct: number[];
  marks: number;
  prompt_tr: string | null;
  options_tr: string[] | null;
  style: { size?: string; dir?: string } | null;
  model_answer: string | null;
};

/** Questions the student answers in words; staff mark them. */
export const isWritten = (kind: string) => kind === 'short' || kind === 'long';
/** Longest answer kept for each written kind. */
export const WRITTEN_MAX = { short: 1000, long: 8000 } as const;

export const getExam = (activityId: number) =>
  queryOne<Exam>('SELECT * FROM exams WHERE activity_id = $1', [activityId]);

export type ExamWindow = 'before' | 'open' | 'closed';
export function examWindow(e: Pick<Exam, 'opens_at' | 'closes_at'>, now = Date.now()): ExamWindow {
  if (now < new Date(e.opens_at).getTime()) return 'before';
  if (now >= new Date(e.closes_at).getTime()) return 'closed';
  return 'open';
}

export const questionsOf = (activityId: number) =>
  query<Question>(
    'SELECT id, kind, prompt, options, correct, marks, prompt_tr, options_tr, style, model_answer FROM exam_questions WHERE activity_id = $1 AND NOT archived ORDER BY sort, id',
    [activityId]
  );

/** True when the picked options exactly match the right ones. */
function isRight(q: Question, picked: number[] | string | undefined) {
  if (!Array.isArray(picked) || !picked.length) return false;
  const a = [...new Set(picked)].sort();
  const b = [...q.correct].sort();
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Marks an attempt from its saved answers. The questions are read on the server; nothing the browser says about scores is used. */
/**
 * Score of an attempt: options marked against the right answers, written answers by the marks staff gave.
 * A written answer left blank gets 0 without waiting for a marker; one with text waits until it is marked.
 */
export function scoreOf(att: Pick<Attempt, 'question_ids' | 'answers' | 'written'>, qs: Question[]) {
  const byId = new Map(qs.map((q) => [Number(q.id), q]));
  let score = 0, total = 0, waiting = 0;
  for (const id of att.question_ids) {
    const q = byId.get(Number(id));
    if (!q) continue;
    total += q.marks;
    if (isWritten(q.kind)) {
      const given = att.written?.[String(id)];
      const text = att.answers[String(id)];
      if (typeof given === 'number') score += Math.min(q.marks, Math.max(0, given));
      else if (typeof text === 'string' && text.trim()) waiting++;
    } else if (isRight(q, att.answers[String(id)])) score += q.marks;
  }
  return { score, total, waiting };
}

/** Marks an attempt from its saved answers. The questions are read on the server; nothing the browser says about scores is used. */
export async function gradeAttempt(att: Attempt, auto: boolean) {
  const qs = await questionsOf(Number(att.activity_id));
  const { score, total, waiting } = scoreOf(att, qs);
  // Only the first close wins (a second submit or a parallel auto-close changes nothing).
  return queryOne<Attempt>(
    `UPDATE exam_attempts
        SET submitted_at = CASE WHEN $4::boolean THEN LEAST(now(), deadline) ELSE now() END, auto_closed = $4::boolean, score = $2, total = $3, needs_marking = $5
      WHERE id = $1 AND submitted_at IS NULL RETURNING *`,
    [att.id, score, total, auto, waiting > 0]
  );
}

/**
 * Staff give marks to written answers of a submitted attempt (each a whole number from 0 to the question's marks).
 * The score is worked out again on the server; when no written answer is left unmarked the attempt is done.
 */
export async function markAttempt(staffId: number, attemptId: number, marks: Record<string, number>) {
  const att = await queryOne<Attempt>('SELECT * FROM exam_attempts WHERE id = $1 AND submitted_at IS NOT NULL', [attemptId]);
  if (!att) return { ok: false as const, error: 'Attempt not found.' };
  const qs = await questionsOf(Number(att.activity_id));
  const byId = new Map(qs.map((q) => [String(q.id), q]));
  const ids = new Set(att.question_ids.map(String));
  const next: Record<string, number> = { ...(att.written ?? {}) };
  for (const [qid, raw] of Object.entries(marks ?? {})) {
    const q = byId.get(qid);
    if (!q || !ids.has(qid) || !isWritten(q.kind)) return { ok: false as const, error: 'Unknown question.' };
    const m = Number(raw);
    if (!Number.isInteger(m) || m < 0 || m > q.marks) return { ok: false as const, error: `Marks must be a whole number from 0 to ${q.marks}.` };
    next[qid] = m;
  }
  const { score, total, waiting } = scoreOf({ ...att, written: next }, qs);
  await query(
    `UPDATE exam_attempts SET written = $2::text::jsonb, score = $3, total = $4, needs_marking = $5, marked_by = $6, marked_at = now() WHERE id = $1`,
    [attemptId, JSON.stringify(next), score, total, waiting > 0, staffId]
  );
  return { ok: true as const, activityId: Number(att.activity_id), userId: Number(att.user_id), waiting };
}

/** Closes any attempt whose time ran out (the student shut the tab, lost power, etc.). */
export async function closeExpired(userId: number, activityId: number) {
  const open = await query<Attempt>(
    `SELECT * FROM exam_attempts WHERE user_id = $1 AND activity_id = $2 AND submitted_at IS NULL
        AND deadline + interval '15 seconds' < now()`,
    [userId, activityId]
  );
  for (const a of open) await gradeAttempt(a, true);
}

export const attemptsOf = (userId: number, activityId: number) =>
  query<Attempt>('SELECT * FROM exam_attempts WHERE user_id = $1 AND activity_id = $2 ORDER BY attempt_no', [userId, activityId]);

export function formatExamTime(d: Date | string) {
  return new Date(d).toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/** For a datetime-local input, in Pakistan time. */
export function toPkInput(d: Date | string) {
  const t = new Date(new Date(d).getTime() + 5 * 3600_000);
  return t.toISOString().slice(0, 16);
}

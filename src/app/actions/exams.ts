'use server';

import { revalidatePath } from 'next/cache';
import { notify } from '@/lib/push';
import { formatClassTime } from '@/lib/live';
import { batchStudents, tellStudents } from '@/lib/studentUpdates';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { openableActivity } from '@/lib/access';
import { attemptsOf, closeExpired, examWindow, getExam, gradeAttempt, isWritten, markAttempt, questionsOf, WRITTEN_MAX, type Attempt } from '@/lib/exam';
import { staffCanSeeSubject } from '@/lib/access';
import type { ActionResult } from './courses';
import { hit, waitText } from '@/lib/rateLimit';
import { cleanStyle, type QuestionStyle } from '@/components/RichText';
import { languageOf, translateConfigured, translateQuestion } from '@/lib/translate';

const cleanTitle = (t: string) => {
  const v = String(t || '').trim().replace(/\s+/g, ' ');
  return v && v.length <= 150 ? v : null;
};

/** "2026-12-20T19:00" typed in Pakistan time → Date. */
function pkTime(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(v || ''))) return null;
  const d = new Date(`${v}:00+05:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function batchOfActivity(id: number) {
  const r = await queryOne<{ batch_id: string }>(
    `SELECT s.batch_id FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id WHERE a.id = $1`,
    [id]
  );
  return r ? Number(r.batch_id) : null;
}

function refresh(batchId: number | null, examId: number) {
  revalidatePath(`/admin/exams/${examId}`);
  if (batchId) {
    revalidatePath(`/admin/batches/${batchId}`);
    revalidatePath(`/learn/${batchId}`);
  }
}

export type ExamSettings = { opens: string; closes: string; durationMin: number; passPercent: number; maxAttempts: number; showAnswers: boolean; shuffle: boolean };

function checkSettings(s: ExamSettings) {
  const opens = pkTime(s.opens);
  const closes = pkTime(s.closes);
  if (!opens || !closes) return { error: 'Pick the opening and closing time.' } as const;
  if (closes <= opens) return { error: 'Closing time must be after the opening time.' } as const;
  const dur = Math.round(Number(s.durationMin));
  if (!Number.isFinite(dur) || dur < 1 || dur > 600) return { error: 'Time limit must be 1 to 600 minutes.' } as const;
  const pass = Math.round(Number(s.passPercent));
  if (!Number.isFinite(pass) || pass < 0 || pass > 100) return { error: 'Pass mark must be 0 to 100%.' } as const;
  const tries = Math.round(Number(s.maxAttempts));
  if (!Number.isFinite(tries) || tries < 1 || tries > 10) return { error: 'Attempts must be 1 to 10.' } as const;
  return { v: { opens, closes, dur, pass, tries, showAnswers: Boolean(s.showAnswers), shuffle: Boolean(s.shuffle) } } as const;
}

// ── Admin ────────────────────────────────────────────────────────────────────

export async function createExam(sectionId: number, title: string, s: ExamSettings): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };
  const c = checkSettings(s);
  if ('error' in c) return { ok: false, error: c.error! };
  const section = await queryOne<{ batch_id: string }>(
    'SELECT s.batch_id FROM sections x JOIN subjects s ON s.id = x.subject_id WHERE x.id = $1 AND NOT x.archived',
    [sectionId]
  );
  if (!section) return { ok: false, error: 'Section not found.' };
  // New exams start hidden: questions are added first, then the admin shows it to students.
  const row = await queryOne<{ id: string }>(
    `INSERT INTO activities (section_id, kind, title, visible, created_by, sort)
     VALUES ($1, 'exam', $2, false, $3, COALESCE((SELECT MAX(sort) + 1 FROM activities WHERE section_id = $1), 0)) RETURNING id`,
    [sectionId, t, admin.id]
  );
  const id = Number(row!.id);
  const v = c.v;
  await query(
    `INSERT INTO exams (activity_id, opens_at, closes_at, duration_min, pass_percent, max_attempts, show_answers, shuffle)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, v.opens.toISOString(), v.closes.toISOString(), v.dur, v.pass, v.tries, v.showAnswers, v.shuffle]
  );
  await audit(admin.id, 'create', 'activity', id, { kind: 'exam', title: t });
  refresh(Number(section.batch_id), id);
  return { ok: true, id };
}

export async function updateExam(examId: number, s: ExamSettings): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const c = checkSettings(s);
  if ('error' in c) return { ok: false, error: c.error! };
  const v = c.v;
  const was = await queryOne<{ opens_at: Date | string; closes_at: Date | string; title: string; shown: boolean }>(
    'SELECT t.opens_at, t.closes_at, a.title, a.visible AND NOT a.archived AS shown FROM exams t JOIN activities a ON a.id = t.activity_id WHERE t.activity_id = $1', [examId]);
  const row = await queryOne(
    `UPDATE exams SET opens_at = $2, closes_at = $3, duration_min = $4, pass_percent = $5, max_attempts = $6, show_answers = $7, shuffle = $8
      WHERE activity_id = $1 RETURNING activity_id`,
    [examId, v.opens.toISOString(), v.closes.toISOString(), v.dur, v.pass, v.tries, v.showAnswers, v.shuffle]
  );
  if (!row) return { ok: false, error: 'Exam not found.' };
  await audit(admin.id, 'update', 'exam', examId, { opens: v.opens, closes: v.closes, duration: v.dur, pass: v.pass, attempts: v.tries });
  const batchId = Number(await batchOfActivity(examId));
  if (batchId && was?.shown && v.closes.getTime() > Date.now() && (new Date(was.opens_at).getTime() !== v.opens.getTime() || new Date(was.closes_at).getTime() !== v.closes.getTime()))
    await tellStudents(await batchStudents(batchId), { about: `exam-${examId}`, cat: 'exam', title: 'Exam time changed', body: `${was.title} · ${formatClassTime(v.opens)} to ${formatClassTime(v.closes)}`, url: `/learn/${batchId}/exam/${examId}`, batchId });
  refresh(await batchOfActivity(examId), examId);
  return { ok: true };
}

export type QuestionInput = {
  kind: 'single' | 'multi' | 'truefalse' | 'short' | 'long'; prompt: string; options: string[]; correct: number[]; marks: number;
  /** Written questions only: a guide for the marker, never shown to students. */
  modelAnswer?: string;
  /** The other language (optional): same options in the same order. */
  promptTr?: string; optionsTr?: string[];
  style?: QuestionStyle;
};

const TF = { en: ['True', 'False'], ur: ['صحیح', 'غلط'] };

function checkQuestion(q: QuestionInput) {
  const kind = q.kind;
  if (!['single', 'multi', 'truefalse', 'short', 'long'].includes(kind)) return { error: 'Pick the question type.' } as const;
  const prompt = String(q.prompt || '').trim();
  if (!prompt || prompt.length > 2000) return { error: 'Write the question (up to 2000 characters).' } as const;
  if (isWritten(kind)) {
    const marks = Math.round(Number(q.marks));
    if (!Number.isFinite(marks) || marks < 1 || marks > 100) return { error: 'Marks must be 1 to 100.' } as const;
    const modelAnswer = String(q.modelAnswer || '').trim();
    if (modelAnswer.length > 5000) return { error: 'The model answer can be up to 5000 characters.' } as const;
    const promptTr = String(q.promptTr || '').trim();
    if (promptTr.length > 2000) return { error: 'The translated question can be up to 2000 characters.' } as const;
    return { v: { kind, prompt, options: [] as string[], correct: [] as number[], marks, promptTr: promptTr || null, optionsTr: null, style: cleanStyle(q.style), modelAnswer: modelAnswer || null } } as const;
  }
  const options = kind === 'truefalse' ? ['True', 'False'] : (q.options || []).map((o) => String(o || '').trim()).filter(Boolean);
  if (options.length < 2 || options.length > 8) return { error: 'Give 2 to 8 options.' } as const;
  if (options.some((o) => o.length > 500)) return { error: 'Each option can be up to 500 characters.' } as const;
  const correct = [...new Set((q.correct || []).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < options.length);
  if (correct.length === 0) return { error: 'Mark the right answer.' } as const;
  if (kind !== 'multi' && correct.length !== 1) return { error: 'This type has exactly one right answer.' } as const;
  const marks = Math.round(Number(q.marks));
  if (!Number.isFinite(marks) || marks < 1 || marks > 100) return { error: 'Marks must be 1 to 100.' } as const;
  // Translation: optional, but when given it must line up with the options one to one.
  const promptTr = String(q.promptTr || '').trim();
  let optionsTr: string[] | null = null;
  if (promptTr) {
    if (promptTr.length > 2000) return { error: 'The translated question can be up to 2000 characters.' } as const;
    optionsTr = kind === 'truefalse' ? TF[languageOf(prompt) === 'ur' ? 'en' : 'ur'] : (q.optionsTr || []).map((o) => String(o || '').trim());
    if (optionsTr.length !== options.length || optionsTr.some((o) => !o || o.length > 500))
      return { error: 'Translate every option too (or clear the translation).' } as const;
  }
  return { v: { kind, prompt, options, correct, marks, promptTr: promptTr || null, optionsTr, style: cleanStyle(q.style), modelAnswer: null } } as const;
}

/** Questions are locked once anyone has started, so a mark already given cannot change under a student. */
async function examStarted(examId: number) {
  return (await queryOne('SELECT 1 FROM exam_attempts WHERE activity_id = $1 LIMIT 1', [examId])) !== null;
}

export async function saveQuestion(examId: number, questionId: number | null, q: QuestionInput): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!(await getExam(examId))) return { ok: false, error: 'Exam not found.' };
  if (await examStarted(examId)) return { ok: false, error: 'Students have already started this exam, so its questions are locked.' };
  const c = checkQuestion(q);
  if ('error' in c) return { ok: false, error: c.error! };
  const v = c.v;
  let id = questionId;
  if (questionId === null) {
    const row = await queryOne<{ id: string }>(
      `INSERT INTO exam_questions (activity_id, kind, prompt, options, correct, marks, prompt_tr, options_tr, style, model_answer, sort)
       VALUES ($1, $2, $3, $4::text::jsonb, $5::text::jsonb, $6, $7, $8::text::jsonb, $9::text::jsonb, $10, COALESCE((SELECT MAX(sort) + 1 FROM exam_questions WHERE activity_id = $1), 0)) RETURNING id`,
      [examId, v.kind, v.prompt, JSON.stringify(v.options), JSON.stringify(v.correct), v.marks, v.promptTr, v.optionsTr ? JSON.stringify(v.optionsTr) : null, JSON.stringify(v.style), v.modelAnswer]
    );
    id = Number(row!.id);
  } else {
    const row = await queryOne(
      `UPDATE exam_questions SET kind = $3, prompt = $4, options = $5::text::jsonb, correct = $6::text::jsonb, marks = $7, prompt_tr = $8, options_tr = $9::text::jsonb, style = $10::text::jsonb, model_answer = $11
        WHERE id = $1 AND activity_id = $2 AND NOT archived RETURNING id`,
      [questionId, examId, v.kind, v.prompt, JSON.stringify(v.options), JSON.stringify(v.correct), v.marks, v.promptTr, v.optionsTr ? JSON.stringify(v.optionsTr) : null, JSON.stringify(v.style), v.modelAnswer]
    );
    if (!row) return { ok: false, error: 'Question not found.' };
  }
  await audit(admin.id, questionId === null ? 'create' : 'update', 'exam_question', id, { exam: examId });
  refresh(await batchOfActivity(examId), examId);
  return { ok: true, id: id ?? undefined };
}

export async function archiveQuestion(examId: number, questionId: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (await examStarted(examId)) return { ok: false, error: 'Students have already started this exam, so its questions are locked.' };
  const row = await queryOne('UPDATE exam_questions SET archived = true WHERE id = $1 AND activity_id = $2 RETURNING id', [questionId, examId]);
  if (!row) return { ok: false, error: 'Question not found.' };
  await audit(admin.id, 'archive', 'exam_question', questionId, { exam: examId });
  refresh(await batchOfActivity(examId), examId);
  return { ok: true };
}

// ── Students ─────────────────────────────────────────────────────────────────

function shuffled<T>(a: T[]) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Starts (or resumes) an attempt. Every rule is checked here on the server, with the server's clock. */
export async function startAttempt(examId: number): Promise<ActionResult> {
  const user = await requireUser('student');
  {
    const v = await hit('examStartSubmit', user.id);
    if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  }
  const item = await openableActivity(user, examId);
  const exam = item?.kind === 'exam' ? await getExam(examId) : null;
  if (!exam) return { ok: false, error: 'Exam not found.' };
  await closeExpired(user.id, examId);
  const win = examWindow(exam);
  if (win === 'before') return { ok: false, error: 'This exam has not opened yet.' };
  if (win === 'closed') return { ok: false, error: 'This exam has closed.' };

  const tries = await attemptsOf(user.id, examId);
  if (tries.some((a) => !a.submitted_at)) return { ok: true }; // already running: resume it
  if (tries.length >= exam.max_attempts) return { ok: false, error: 'You have used all your attempts.' };

  const qs = await questionsOf(examId);
  if (qs.length === 0) return { ok: false, error: 'This exam has no questions yet.' };
  const ids = qs.map((q) => Number(q.id));
  const order = exam.shuffle ? shuffled(ids) : ids;
  const deadline = Math.min(Date.now() + exam.duration_min * 60_000, new Date(exam.closes_at).getTime());
  try {
    const row = await queryOne<{ id: string }>(
      `INSERT INTO exam_attempts (user_id, activity_id, attempt_no, deadline, question_ids) VALUES ($1, $2, $3, $4, $5::text::jsonb) RETURNING id`,
      [user.id, examId, tries.length + 1, new Date(deadline).toISOString(), JSON.stringify(order)]
    );
    await audit(user.id, 'start', 'exam_attempt', Number(row!.id), { exam: examId });
  } catch {
    // Two clicks at once: the other one created the attempt.
  }
  return { ok: true };
}

async function ownOpenAttempt(userId: number, attemptId: number) {
  return queryOne<Attempt>('SELECT * FROM exam_attempts WHERE id = $1 AND user_id = $2 AND submitted_at IS NULL', [attemptId, userId]);
}

/** Saves one answer. Refused after the deadline (plus a few seconds for the network). */
export async function saveAnswer(attemptId: number, questionId: number, picked: number[] | string): Promise<ActionResult> {
  const user = await requireUser('student');
  {
    const v = await hit('examAnswer', user.id);
    if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  }
  const att = await ownOpenAttempt(user.id, attemptId);
  if (!att) return { ok: false, error: 'This attempt is closed.' };
  if (!att.question_ids.map(Number).includes(Number(questionId))) return { ok: false, error: 'Unknown question.' };
  // Written questions keep the typed text (up to their limit); the others keep option numbers only.
  const qk = await queryOne<{ kind: string }>('SELECT kind FROM exam_questions WHERE id = $1 AND activity_id = $2', [questionId, att.activity_id]);
  if (!qk) return { ok: false, error: 'Unknown question.' };
  const clean = isWritten(qk.kind)
    ? String(typeof picked === 'string' ? picked : '').replace(/\r\n/g, '\n').slice(0, WRITTEN_MAX[qk.kind as 'short' | 'long'])
    : [...new Set((Array.isArray(picked) ? picked : []).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < 8).slice(0, 8);
  const row = await queryOne(
    `UPDATE exam_attempts SET answers = answers || jsonb_build_object($3::text, $4::text::jsonb)
      WHERE id = $1 AND user_id = $2 AND submitted_at IS NULL AND now() <= deadline + interval '15 seconds' RETURNING id`,
    [attemptId, user.id, String(questionId), JSON.stringify(clean)]
  );
  if (!row) {
    await gradeAttempt(att, true);
    return { ok: false, error: 'Time is up. Your saved answers were submitted.' };
  }
  return { ok: true };
}

export async function submitAttempt(attemptId: number): Promise<ActionResult> {
  const user = await requireUser('student');
  {
    const v = await hit('examStartSubmit', user.id);
    if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  }
  const att = await ownOpenAttempt(user.id, attemptId);
  if (!att) return { ok: true }; // already submitted (e.g. by the timer)
  const late = Date.now() > new Date(att.deadline).getTime() + 15_000;
  await gradeAttempt(att, late);
  await audit(user.id, 'submit', 'exam_attempt', attemptId, { exam: Number(att.activity_id), late });
  const b = await batchOfActivity(Number(att.activity_id));
  if (b) revalidatePath(`/learn/${b}/exam/${att.activity_id}`);
  return { ok: true };
}

// ── Bulk import (same sheet layout as the old exam portal: question, A, B, C, D, correct) ─────

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export async function importQuestions(examId: number, csv: string): Promise<ActionResult & { count?: number }> {
  const admin = await requireUser('admin');
  {
    const v = await hit('importCsv', admin.id);
    if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  }
  if (!(await getExam(examId))) return { ok: false, error: 'Exam not found.' };
  if (await examStarted(examId)) return { ok: false, error: 'Students have already started this exam, so its questions are locked.' };
  if (typeof csv !== 'string' || csv.length > 1_000_000) return { ok: false, error: 'The file is too big (1 MB at most).' };
  const rows = parseCsv(csv);
  if (rows.length < 2) return { ok: false, error: 'The file has no questions.' };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (n: string) => head.indexOf(n);
  const qi = col('question');
  const ci = col('correct');
  const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].filter((l) => col(l) >= 0);
  const mi = col('marks');
  if (qi < 0 || ci < 0 || letters.length < 2) return { ok: false, error: 'The first row must have the columns question, A, B, C, D and correct.' };
  if (rows.length - 1 > 500) return { ok: false, error: 'Up to 500 questions per file.' };

  const ready: { kind: 'single' | 'multi'; prompt: string; options: string[]; correct: number[]; marks: number }[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const opts: string[] = [];
    const letterOf: string[] = [];
    for (const l of letters) {
      const v = (row[col(l)] ?? '').trim();
      if (v) {
        opts.push(v);
        letterOf.push(l);
      }
    }
    // correct may be "B" or "A,C" (several right answers)
    const want = (row[ci] ?? '').toLowerCase().split(/[,;\s]+/).filter(Boolean);
    const correct = want.map((w) => letterOf.indexOf(w)).filter((i) => i >= 0);
    const c = checkQuestion({
      kind: correct.length > 1 ? 'multi' : 'single',
      prompt: row[qi] ?? '',
      options: opts,
      correct,
      marks: mi >= 0 ? Number(row[mi] || 1) : 1,
    });
    if ('error' in c) return { ok: false, error: `Row ${r + 1}: ${c.error}` };
    ready.push(c.v as (typeof ready)[number]);
  }
  for (const v of ready) {
    await query(
      `INSERT INTO exam_questions (activity_id, kind, prompt, options, correct, marks, sort)
       VALUES ($1, $2, $3, $4::text::jsonb, $5::text::jsonb, $6, COALESCE((SELECT MAX(sort) + 1 FROM exam_questions WHERE activity_id = $1), 0))`,
      [examId, v.kind, v.prompt, JSON.stringify(v.options), JSON.stringify(v.correct), v.marks]
    );
  }
  await audit(admin.id, 'import', 'exam_question', examId, { count: ready.length });
  refresh(await batchOfActivity(examId), examId);
  return { ok: true, count: ready.length };
}

// ── Urdu ⇄ English ───────────────────────────────────────────────────────────

export type DraftTranslation = { ok: true; prompt: string; options: string[]; to: 'ur' | 'en' } | { ok: false; error: string };

/** Translates the question being written; the admin checks and edits it before saving. Nothing is stored here. */
export async function translateDraft(kind: QuestionInput['kind'], prompt: string, options: string[]): Promise<DraftTranslation> {
  const admin = await requireUser('admin');
  {
    const v = await hit('translate', admin.id);
    if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  }
  if (!translateConfigured()) return { ok: false, error: 'Automatic translation is not set up on the server yet (LibreTranslate). You can type the translation yourself.' };
  const p = String(prompt || '').trim();
  if (!p || p.length > 2000) return { ok: false, error: 'Write the question first.' };
  const to = languageOf(p) === 'ur' ? 'en' : 'ur';
  const opts = kind === 'truefalse' ? [] : (options || []).map((o) => String(o || '').trim().slice(0, 500));
  const r = await translateQuestion(p, opts, to);
  if (!r) return { ok: false, error: 'The translation server did not answer. Try again, or type it yourself.' };
  return { ok: true, prompt: r.prompt, options: kind === 'truefalse' ? TF[to] : r.options, to };
}

/** Fills in the translation for every question that has none (e.g. after a CSV import). */
export async function translateMissing(examId: number): Promise<ActionResult & { count?: number }> {
  const admin = await requireUser('admin');
  {
    const v = await hit('translateBulk', admin.id);
    if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  }
  if (!translateConfigured()) return { ok: false, error: 'Automatic translation is not set up on the server yet.' };
  if (await examStarted(examId)) return { ok: false, error: 'Students have already started this exam, so its questions are locked.' };
  const qs = (await questionsOf(examId)).filter((q) => !q.prompt_tr);
  let done = 0;
  for (const q of qs.slice(0, 100)) {
    const to = languageOf(q.prompt) === 'ur' ? 'en' : 'ur';
    const r = await translateQuestion(q.prompt, q.kind === 'truefalse' ? [] : q.options, to);
    if (!r) continue;
    const opts = q.kind === 'truefalse' ? TF[to] : r.options;
    await query('UPDATE exam_questions SET prompt_tr = $2, options_tr = $3::text::jsonb WHERE id = $1 AND prompt_tr IS NULL', [q.id, r.prompt, JSON.stringify(opts)]);
    done++;
  }
  await audit(admin.id, 'translate', 'exam_question', examId, { count: done });
  refresh(await batchOfActivity(examId), examId);
  if (done < qs.length) return { ok: false, error: `Translated ${done} of ${qs.length}. Press again for the rest.` };
  return { ok: true, count: done };
}

/** Staff give marks to the written answers of one attempt. Trainers only for subjects they teach. */
export async function markWrittenAnswers(attemptId: number, marks: Record<string, number>): Promise<ActionResult> {
  const staff = await requireUser('admin', 'trainer');
  if (!Number.isInteger(attemptId) || attemptId <= 0) return { ok: false, error: 'Attempt not found.' };
  const a = await queryOne<{ activity_id: string; subject_id: string }>(
    'SELECT t.activity_id, x.subject_id FROM exam_attempts t JOIN activities a ON a.id = t.activity_id JOIN sections x ON x.id = a.section_id WHERE t.id = $1',
    [attemptId]
  );
  const batch = a ? await batchOfActivity(Number(a.activity_id)) : null;
  if (!a || !batch || !(await staffCanSeeSubject(staff, Number(a.subject_id)))) return { ok: false, error: 'Attempt not found.' };
  const r = await markAttempt(staff.id, attemptId, marks);
  if (!r.ok) return { ok: false, error: r.error };
  await audit(staff.id, 'mark', 'exam_attempt', attemptId, { exam: r.activityId, marks });
  if (!r.waiting) await notify([r.userId], { title: 'Your written answers are marked', body: 'Open the exam to see your marks.', url: `/learn/${batch}/exam/${r.activityId}`, tag: `mark-${attemptId}` });
  revalidatePath(`/admin/exams/${r.activityId}/marking`);
  revalidatePath(`/learn/${batch}/exam/${r.activityId}`);
  revalidatePath(`/admin/batches/${batch}/results`);
  revalidatePath('/dashboard');
  return { ok: true };
}

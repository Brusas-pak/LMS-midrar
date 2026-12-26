import 'server-only';
import { audit, query, queryOne } from '@/lib/db';
import { openableBatch, staffCanSeeSubject } from '@/lib/access';
import type { CurrentUser } from '@/lib/auth';

/**
 * Flashcards: a deck per subject. Staff (admins, and trainers of that subject) add, edit and hide cards.
 * Students study with Leitner boxes: "I know it" moves a card up a box and further away, "Review again" back to box 0.
 * Cards are hidden (archived), never deleted.
 */

const DAYS = [0, 1, 3, 7, 14, 30]; // wait after "I know it", by the new box
const SESSION = 20;
type Result = { ok: boolean; error?: string; added?: number };

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

/** The subject, if this user may open it (admins; trainers who teach it; students enrolled in its batch). */
export async function subjectFor(user: CurrentUser, subjectId: number) {
  if (!Number.isInteger(subjectId) || subjectId <= 0) return null;
  const s = await queryOne<{ id: string; batch_id: string; title: string }>('SELECT id, batch_id, title FROM subjects WHERE id = $1 AND NOT archived', [subjectId]);
  if (!s || !(await openableBatch(user, Number(s.batch_id)))) return null;
  if (user.role === 'trainer' && !(await staffCanSeeSubject(user, subjectId))) return null;
  return { id: Number(s.id), batchId: Number(s.batch_id), title: s.title };
}

const isStaff = (u: CurrentUser) => u.role === 'admin' || u.role === 'trainer';

// ── Staff ───────────────────────────────────────────────────────────────────

export type Card = { id: number; front: string; back: string };

export async function deckCards(subjectId: number): Promise<Card[]> {
  const rows = await query<{ id: string; front: string; back: string }>(
    'SELECT id, front, back FROM flashcards WHERE subject_id = $1 AND NOT archived ORDER BY sort, id LIMIT 1000',
    [subjectId]
  );
  return rows.map((r) => ({ id: Number(r.id), front: r.front, back: r.back }));
}

/** Adds up to 200 cards at once. */
export async function addCards(user: CurrentUser, subjectId: number, pairs: { front: string; back: string }[]): Promise<Result> {
  if (!isStaff(user) || !(await subjectFor(user, subjectId))) return { ok: false, error: 'Subject not found.' };
  const list = (Array.isArray(pairs) ? pairs : []).slice(0, 200).map((p) => ({ front: clean(p?.front, 500), back: clean(p?.back, 1000) })).filter((p) => p.front && p.back);
  if (!list.length) return { ok: false, error: 'Write a question and its answer.' };
  const start = await queryOne<{ n: number }>('SELECT COALESCE(MAX(sort) + 1, 0)::int AS n FROM flashcards WHERE subject_id = $1', [subjectId]);
  let sort = start?.n ?? 0;
  for (const p of list) {
    await query('INSERT INTO flashcards (subject_id, front, back, sort, created_by) VALUES ($1, $2, $3, $4, $5)', [subjectId, p.front, p.back, sort++, user.id]);
  }
  await audit(user.id, 'add_cards', 'subject', subjectId, { count: list.length });
  return { ok: true, added: list.length };
}

async function cardSubject(user: CurrentUser, cardId: number) {
  if (!Number.isInteger(cardId) || cardId <= 0) return null;
  const c = await queryOne<{ subject_id: string }>('SELECT subject_id FROM flashcards WHERE id = $1 AND NOT archived', [cardId]);
  return c ? subjectFor(user, Number(c.subject_id)) : null;
}

export async function editCard(user: CurrentUser, cardId: number, front: string, back: string): Promise<Result> {
  if (!isStaff(user) || !(await cardSubject(user, cardId))) return { ok: false, error: 'Card not found.' };
  const f = clean(front, 500), b = clean(back, 1000);
  if (!f || !b) return { ok: false, error: 'Both sides need text.' };
  await query('UPDATE flashcards SET front = $2, back = $3, updated_at = now() WHERE id = $1', [cardId, f, b]);
  await audit(user.id, 'edit', 'flashcard', cardId, {});
  return { ok: true };
}

export async function hideCard(user: CurrentUser, cardId: number): Promise<Result> {
  if (!isStaff(user) || !(await cardSubject(user, cardId))) return { ok: false, error: 'Card not found.' };
  await query('UPDATE flashcards SET archived = true, updated_at = now() WHERE id = $1', [cardId]);
  await audit(user.id, 'archive', 'flashcard', cardId, {});
  return { ok: true };
}

// ── Students ────────────────────────────────────────────────────────────────

export type Deck = { total: number; known: number; due: number; fresh: number; queue: Card[] };

/** Cards waiting now (due ones first, then new ones), and how far the student is. */
export async function studyDeck(userId: number, subjectId: number): Promise<Deck> {
  const s = await queryOne<{ total: string; known: string; due: string; fresh: string }>(
    `SELECT count(*) AS total,
            count(*) FILTER (WHERE p.box >= 4) AS known,
            count(*) FILTER (WHERE p.due_at <= now()) AS due,
            count(*) FILTER (WHERE p.card_id IS NULL) AS fresh
       FROM flashcards f LEFT JOIN flashcard_progress p ON p.card_id = f.id AND p.user_id = $2
      WHERE f.subject_id = $1 AND NOT f.archived`,
    [subjectId, userId]
  );
  const queue = await query<{ id: string; front: string; back: string }>(
    `SELECT f.id, f.front, f.back
       FROM flashcards f LEFT JOIN flashcard_progress p ON p.card_id = f.id AND p.user_id = $2
      WHERE f.subject_id = $1 AND NOT f.archived AND (p.card_id IS NULL OR p.due_at <= now())
      ORDER BY (p.card_id IS NULL), p.due_at, f.sort, f.id LIMIT ${SESSION}`,
    [subjectId, userId]
  );
  return {
    total: Number(s?.total ?? 0), known: Number(s?.known ?? 0), due: Number(s?.due ?? 0), fresh: Number(s?.fresh ?? 0),
    queue: queue.map((r) => ({ id: Number(r.id), front: r.front, back: r.back })),
  };
}

/** Saves one answer. The card must be in a course the student can open. */
export async function reviewCard(user: CurrentUser, cardId: number, known: boolean): Promise<Result> {
  if (user.role !== 'student' || !(await cardSubject(user, cardId))) return { ok: false, error: 'Card not found.' };
  const cur = await queryOne<{ box: number }>('SELECT box FROM flashcard_progress WHERE user_id = $1 AND card_id = $2', [user.id, cardId]);
  const box = known ? Math.min(5, (cur?.box ?? 0) + 1) : 0;
  const wait = known ? `${DAYS[box]} days` : '10 minutes';
  await query(
    `INSERT INTO flashcard_progress (user_id, card_id, box, due_at, reviews, last_at) VALUES ($1, $2, $3, now() + $4::interval, 1, now())
     ON CONFLICT (user_id, card_id) DO UPDATE SET box = $3, due_at = now() + $4::interval, reviews = flashcard_progress.reviews + 1, last_at = now()`,
    [user.id, cardId, box, wait]
  );
  return { ok: true };
}

/** Subject decks with cards to review now (seen before and due, or added in the last 14 days and not seen yet). */
export async function cardsToReview(userId: number, batchIds: number[]) {
  if (!batchIds.length) return [];
  const rows = await query<{ subject_id: string; batch_id: string; subject: string; n: string }>(
    `SELECT s.id AS subject_id, s.batch_id, s.title AS subject, count(*) AS n
       FROM flashcards f JOIN subjects s ON s.id = f.subject_id AND NOT s.archived
       LEFT JOIN flashcard_progress p ON p.card_id = f.id AND p.user_id = $2
      WHERE s.batch_id = ANY($1::bigint[]) AND NOT f.archived
        AND ((p.card_id IS NOT NULL AND p.due_at <= now()) OR (p.card_id IS NULL AND f.created_at > now() - interval '14 days'))
      GROUP BY s.id, s.batch_id, s.title ORDER BY count(*) DESC LIMIT 3`,
    [batchIds, userId]
  );
  return rows.map((r) => ({ subjectId: Number(r.subject_id), batchId: Number(r.batch_id), subject: r.subject, count: Number(r.n) }));
}

/** Card counts per subject of a batch (for links on the course page). */
export async function deckSizes(batchId: number) {
  const rows = await query<{ subject_id: string; n: string }>(
    `SELECT f.subject_id, count(*) AS n FROM flashcards f JOIN subjects s ON s.id = f.subject_id AND NOT s.archived
      WHERE s.batch_id = $1 AND NOT f.archived GROUP BY f.subject_id`,
    [batchId]
  );
  return new Map(rows.map((r) => [Number(r.subject_id), Number(r.n)]));
}

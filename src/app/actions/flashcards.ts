'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';
import { addCards, editCard, hideCard, reviewCard } from '@/lib/flashcards';

type Res = { ok: boolean; error?: string; added?: number };

export async function addFlashcards(subjectId: number, pairs: { front: string; back: string }[]): Promise<Res> {
  const user = await requireUser('admin', 'trainer');
  const r = await addCards(user, Number(subjectId), pairs);
  revalidatePath('/admin/batches', 'layout');
  return r;
}

export async function editFlashcard(cardId: number, front: string, back: string): Promise<Res> {
  const user = await requireUser('admin', 'trainer');
  const r = await editCard(user, Number(cardId), String(front ?? ''), String(back ?? ''));
  revalidatePath('/admin/batches', 'layout');
  return r;
}

export async function hideFlashcard(cardId: number): Promise<Res> {
  const user = await requireUser('admin', 'trainer');
  const r = await hideCard(user, Number(cardId));
  revalidatePath('/admin/batches', 'layout');
  return r;
}

/** A student's answer to one card. The user id comes from the session only. */
export async function answerFlashcard(cardId: number, known: boolean): Promise<Res> {
  const user = await requireUser('student');
  const v = await hit('flashcard', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  return reviewCard(user, Number(cardId), known === true);
}

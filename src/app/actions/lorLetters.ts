'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';
import { assignLor, setLorCopy } from '@/lib/lor';
import { allowDownload, saveCourseLetter, saveDesign, saveSigner } from '@/lib/lorLetters';
import type { LetterDesign, LetterKind } from '@/lib/letters';

type Res = { ok: boolean; error?: string; id?: number };
const okId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

/** Admins only; the acting person always comes from the session. */
async function office(): Promise<{ id: number } | string> {
  const admin = await requireUser('admin');
  const v = await hit('lorOffice', admin.id);
  return v.ok ? { id: admin.id } : waitText(v.retryAfter);
}

export async function saveLetterDesign(kind: LetterKind, design: LetterDesign): Promise<Res> {
  const a = await office();
  if (typeof a === 'string') return { ok: false, error: a };
  if (kind !== 'exam' && kind !== 'faculty') return { ok: false, error: 'Bad request.' };
  const r = await saveDesign(a.id, kind, design);
  revalidatePath('/admin/lor/letters');
  return r;
}

export async function saveLetterSigner(s: { id: number | null; name: string; title: string; signatureKey: string | null; active: boolean }): Promise<Res> {
  const a = await office();
  if (typeof a === 'string') return { ok: false, error: a };
  if (!s || (s.id !== null && !okId(s.id))) return { ok: false, error: 'Bad request.' };
  const r = await saveSigner(a.id, s);
  revalidatePath('/admin/lor/letters');
  return r;
}

export async function saveLetterCourse(courseId: number, kind: LetterKind, signerId: number | null): Promise<Res> {
  const a = await office();
  if (typeof a === 'string') return { ok: false, error: a };
  if (!okId(courseId) || (kind !== 'exam' && kind !== 'faculty') || (signerId !== null && !okId(signerId))) return { ok: false, error: 'Bad request.' };
  const r = await saveCourseLetter(a.id, courseId, kind, signerId);
  revalidatePath('/admin/lor/letters');
  return r;
}

export async function allowLetterDownload(id: number): Promise<Res> {
  const a = await office();
  if (typeof a === 'string') return { ok: false, error: a };
  if (!okId(id)) return { ok: false, error: 'Request not found.' };
  const r = await allowDownload(a.id, id);
  revalidatePath(`/admin/lor/${id}`);
  revalidatePath('/dashboard/lor');
  return r;
}

export async function changeLorCopy(id: number, copy: 'soft' | 'hard'): Promise<Res> {
  const a = await office();
  if (typeof a === 'string') return { ok: false, error: a };
  if (!okId(id) || (copy !== 'soft' && copy !== 'hard')) return { ok: false, error: 'Bad request.' };
  const r = await setLorCopy(a.id, id, copy);
  revalidatePath(`/admin/lor/${id}`);
  revalidatePath('/dashboard/lor');
  return r;
}

export async function assignLorTo(id: number, staffId: number | null): Promise<Res> {
  const a = await office();
  if (typeof a === 'string') return { ok: false, error: a };
  if (!okId(id) || (staffId !== null && !okId(staffId))) return { ok: false, error: 'Bad request.' };
  const r = await assignLor(a.id, id, staffId);
  revalidatePath('/admin/lor');
  revalidatePath('/admin/lor/coordinators');
  revalidatePath(`/admin/lor/${id}`);
  return r;
}

'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';
import { askPasswordChange, decideRequest } from '@/lib/pwRequests';

/** The signed-in student asks the office for a new password. */
export async function askNewPassword(): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser('student');
  const v = await hit('profile', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  await askPasswordChange(user.id, 'profile');
  revalidatePath('/dashboard/profile');
  return { ok: true };
}

export async function answerPasswordRequest(id: number, approve: boolean): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser('admin');
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Bad request.' };
  const v = await hit('profile', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const r = await decideRequest(user.id, id, approve === true);
  revalidatePath('/admin/users');
  return r;
}

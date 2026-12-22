'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';
import { askMoreTime, decideAccessRequest } from '@/lib/accessRequests';

/** A student asks for more time on a batch whose access ended. The user id comes from the session only. */
export async function requestMoreTime(batchId: number, note: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser('student');
  const v = await hit('accessRequest', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  if (!Number.isInteger(batchId)) return { ok: false, error: 'Course not found.' };
  const r = await askMoreTime(user.id, batchId, String(note ?? ''));
  revalidatePath('/dashboard');
  revalidatePath('/admin/users');
  return r;
}

export async function answerAccessRequest(id: number, approve: boolean, until: string): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireUser('admin');
  if (!Number.isInteger(id)) return { ok: false, error: 'Request not found.' };
  const r = await decideAccessRequest(admin.id, id, approve, String(until ?? ''));
  revalidatePath('/admin/users');
  return r;
}

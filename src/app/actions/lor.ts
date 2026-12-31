'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';
import { answerDispute, applyLor, askNewVivaTime, cancelViva, decideLor, disputeLor, scheduleViva, type LorInput } from '@/lib/lor';

type Res = { ok: boolean; error?: string; id?: number; ref?: string };

function refresh(id?: number) {
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/lor');
  revalidatePath('/admin/lor');
  if (id) revalidatePath(`/admin/lor/${id}`);
}

const okId = (id: unknown) => Number.isInteger(id) && (id as number) > 0;

// ── Student: the user id always comes from the session ──────────────────────

export async function sendLorRequest(input: LorInput): Promise<Res> {
  const user = await requireUser('student');
  const v = await hit('lorApply', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const r = await applyLor(user.id, { ...input, declaration: input?.declaration === true });
  refresh();
  return r;
}

/** The student missed the viva and asks for a new time (once, after the time has passed). */
export async function askNewVivaTimeAction(id: number, note: string): Promise<Res> {
  const user = await requireUser('student');
  if (!okId(id)) return { ok: false, error: 'Request not found.' };
  const v = await hit('lorApply', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const r = await askNewVivaTime(user.id, id, String(note ?? ''));
  refresh(id);
  return r;
}

export async function disputeLorRequest(id: number, reason: string): Promise<Res> {
  const user = await requireUser('student');
  if (!okId(id)) return { ok: false, error: 'Request not found.' };
  const v = await hit('lorApply', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const r = await disputeLor(user.id, id, String(reason ?? ''));
  refresh(id);
  return r;
}

// ── Staff (admins) ──────────────────────────────────────────────────────────

export async function setViva(id: number, when: string, minutes: number, account: string): Promise<Res> {
  const admin = await requireUser('admin');
  if (!okId(id)) return { ok: false, error: 'Request not found.' };
  const acc = account ? Math.trunc(Number(account)) : null;
  if (acc !== null && !(acc > 0)) return { ok: false, error: 'That Zoom account is not available.' };
  const r = await scheduleViva(admin.id, id, String(when ?? ''), Number(minutes), acc);
  refresh(id);
  return r;
}

export async function dropViva(id: number): Promise<Res> {
  const admin = await requireUser('admin');
  if (!okId(id)) return { ok: false, error: 'Request not found.' };
  const r = await cancelViva(admin.id, id);
  refresh(id);
  return r;
}

export async function decideLorRequest(id: number, approve: boolean, note: string): Promise<Res> {
  const admin = await requireUser('admin');
  if (!okId(id)) return { ok: false, error: 'Request not found.' };
  const r = await decideLor(admin.id, id, approve === true, String(note ?? ''));
  refresh(id);
  return r;
}

export async function answerLorDispute(id: number, accept: boolean, reply: string): Promise<Res> {
  const admin = await requireUser('admin');
  if (!okId(id)) return { ok: false, error: 'Request not found.' };
  const r = await answerDispute(admin.id, id, accept === true, String(reply ?? ''));
  refresh(id);
  return r;
}

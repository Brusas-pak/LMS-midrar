'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { requireUser, verifyPassword } from '@/lib/auth';
import { blocked, hit, reset, waitText } from '@/lib/rateLimit';
import { beginSetup, checkCode, clearTwoStep, finishCode, finishSetup, forgetDevices, renewBackupCodes, skipSetup, twoStepState, type StepResult } from '@/lib/twoStep';

// The three below act only on the step cookie of this browser; no user id is ever taken from the page.
export async function submitCode(code: string, trust: boolean): Promise<StepResult> {
  return finishCode(String(code).slice(0, 40), trust === true);
}
export async function submitSetup(code: string, trust: boolean): Promise<StepResult> {
  return finishSetup(String(code).slice(0, 40), trust === true);
}
export async function notNow(): Promise<StepResult> {
  return skipSetup();
}

/** The signed-in person's own password; wrong tries are limited. */
async function ownPassword(userId: number, password: string): Promise<string | null> {
  const b = await blocked('revealPw', userId);
  if (!b.ok) return waitText(b.retryAfter);
  const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    await hit('revealPw', userId);
    return 'Your password is wrong.';
  }
  await reset('revealPw', userId);
  return null;
}

export type ManageState = { error?: string; ok?: string; codes?: string[] } | undefined;

/** Profile: set up, change the phone, get new backup codes, or forget trusted devices. */
export async function manageTwoStep(_prev: ManageState, form: FormData): Promise<ManageState> {
  const me = await requireUser('admin', 'trainer');
  const intent = String(form.get('intent') || '');
  if (!['setup', 'change', 'codes', 'forget'].includes(intent)) return { error: 'Bad request.' };
  const state = await twoStepState(me.id);
  if (!state.ready) return { error: 'Two-step sign-in is not ready on the server yet.' };
  if ((intent === 'setup') === state.on) return { error: 'This has changed. Reload the page and try again.' };
  const problem = await ownPassword(me.id, String(form.get('password') || ''));
  if (problem) return { error: problem };
  if (state.on) {
    const c = await checkCode(me.id, String(form.get('code') || '').slice(0, 40));
    if (!c.ok) return { error: c.error };
  }
  if (intent === 'codes') {
    const codes = await renewBackupCodes(me.id);
    await audit(me.id, 'update', 'two_step', me.id, { newBackupCodes: true });
    return { ok: 'New backup codes are ready. The old ones no longer work.', codes };
  }
  if (intent === 'forget') {
    await forgetDevices(me.id);
    await audit(me.id, 'update', 'two_step', me.id, { devicesForgotten: true });
    return { ok: 'Done. Every device will be asked for a code at its next sign-in.' };
  }
  await beginSetup(me.id, intent === 'change');
  redirect('/login/two-step');
}

/** Super admin: someone lost their phone and their backup codes. */
export async function resetTwoStep(userId: number, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireUser('admin');
  if (!me.superAdmin) return { ok: false, error: 'Only the super admin can do this.' };
  if (!Number.isInteger(userId) || userId <= 0 || userId === me.id) return { ok: false, error: 'Bad request.' };
  const problem = await ownPassword(me.id, String(password));
  if (problem) return { ok: false, error: problem };
  if (!(await twoStepState(userId)).on) return { ok: false, error: 'It is not on for this person.' };
  await clearTwoStep(userId, me.id);
  await audit(me.id, 'update', 'two_step', userId, { reset: true });
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true };
}

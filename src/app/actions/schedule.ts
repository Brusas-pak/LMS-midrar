'use server';

import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { decideWaitingPlan } from '@/lib/whatsappAgent';
import { buildPlan, runPlan, subjectsOfBatches, type ApplyResult, type Option, type PlanRow, type Preview } from '@/lib/scheduleCore';

/** Reads pasted schedule messages and proposes what to do. Changes nothing. */
export async function previewSchedule(text: string): Promise<Preview> {
  await requireUser('admin');
  return buildPlan(text);
}

/** Does the ticked rows after checking each again on the server. */
export async function applySchedule(rows: PlanRow[]): Promise<ApplyResult> {
  const admin = await requireUser('admin');
  return runPlan(admin.id, rows);
}

/** Subjects of one batch, for the picker. */
export async function subjectsFor(batchId: number): Promise<Option[]> {
  await requireUser('admin');
  const id = Math.trunc(Number(batchId));
  if (!Number.isSafeInteger(id) || id <= 0) return [];
  return (await subjectsOfBatches([id]))[String(id)] ?? [];
}

/** Admin: stop showing a notice. */
export async function hideNotice(id: number): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireUser('admin');
  const n = Math.trunc(Number(id));
  const row = await queryOne<{ batch_id: string }>('UPDATE notices SET archived = true WHERE id = $1 AND NOT archived RETURNING batch_id', [n]);
  if (!row) return { ok: false, error: 'Already hidden.' };
  await audit(admin.id, 'update', 'notice', n, { archived: true });
  revalidatePath('/dashboard');
  revalidatePath(`/learn/${row.batch_id}`);
  revalidatePath('/admin/schedule');
  return { ok: true };
}

/** Admin: create or drop the WhatsApp proposal that is waiting for "yes". */
export async function decideWhatsAppPlan(at: number, ok: boolean): Promise<{ ok: boolean; error?: string; text?: string }> {
  const admin = await requireUser('admin');
  const stamp = Number(at);
  if (!Number.isSafeInteger(stamp) || stamp <= 0) return { ok: false, error: 'Bad request.' };
  const res = await decideWaitingPlan(admin.id, stamp, ok === true);
  revalidatePath('/admin/schedule');
  return res;
}

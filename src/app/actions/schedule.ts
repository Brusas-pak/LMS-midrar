'use server';

import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import type { OffHow } from '@/lib/noticeText';
import { closeDayAsked, decideWaitingPlan, takeWaitingPlan, tellOwner, waitingRows } from '@/lib/whatsappAgent';
import { dropOpen, openRowById } from '@/lib/announcements';
import { buildPlan, classRow, officeNote, pickersFor, runPlan, subjectsOfBatches, takeOff, type ApplyResult, type Option, type PlanRow, type Preview } from '@/lib/scheduleCore';

/** Reads pasted schedule messages and proposes what to do. Changes nothing. */
export async function previewSchedule(text: string): Promise<Preview> {
  await requireUser('admin');
  const plan = await buildPlan(text, true);
  const note = plan.ok ? null : officeNote(String(text ?? '').slice(0, 40_000));
  return note ? pickersFor([note]) : plan;
}

/** Does the ticked rows after checking each again on the server. */
export async function applySchedule(rows: PlanRow[], fromWhatsApp?: number): Promise<ApplyResult> {
  const admin = await requireUser('admin');
  // A WhatsApp proposal changed here: take it off WhatsApp first, so it is never created twice.
  const at = Number(fromWhatsApp);
  const wa = fromWhatsApp !== undefined && Number.isSafeInteger(at) && at > 0;
  if (wa && !(await takeWaitingPlan(admin.id, at))) return { ok: false, error: 'This WhatsApp schedule is no longer waiting (done or changed there). Reload the page.' };
  const res = await runPlan(admin.id, rows, wa ? 'whatsapp' : 'lms');
  if (wa && res.ok) {
    const good = res.done.filter((d) => d.ok).length;
    await tellOwner(`Schedule LMS mein badal kar bana diya gaya: ${good} kaam ho gaye. ✅`);
  }
  const days = !wa && res.ok ? rows.filter((r) => r?.tt === true).map((r) => String(r.when).slice(0, 10)) : [];
  if (days.length && res.ok) await closeDayAsked(admin.id, days, res.done.filter((d) => d.ok).length);
  revalidatePath('/admin/schedule');
  return res;
}

/** Admin: open the waiting WhatsApp proposal in the editor (time, Zoom account, name). Changes nothing. */
export async function editWhatsAppPlan(at: number): Promise<Preview> {
  await requireUser('admin');
  const stamp = Number(at);
  if (!Number.isSafeInteger(stamp) || stamp <= 0) return { ok: false, error: 'Bad request.' };
  const rows = await waitingRows(stamp);
  if (!rows) return { ok: false, error: 'This WhatsApp schedule is no longer waiting. Reload the page.' };
  return pickersFor(rows);
}

/** Admin: open one coming class in the editor to change its time. Changes nothing. */
export async function editClass(id: number): Promise<Preview> {
  await requireUser('admin');
  const n = Number(id);
  const row = Number.isSafeInteger(n) && n > 0 ? await classRow(n) : null;
  return row ? pickersFor([row]) : { ok: false, error: 'This class is over or was removed. Reload the page.' };
}

/** Admin: open one orientation in the editor to change its time or name. Changes nothing. */
export async function editOpen(id: number): Promise<Preview> {
  await requireUser('admin');
  const n = Number(id);
  const row = Number.isSafeInteger(n) && n > 0 ? await openRowById(n) : null;
  return row ? pickersFor([row]) : { ok: false, error: 'This one is over or was removed. Reload the page.' };
}

/** Admin: take an orientation or a notice for every student off. The students are told when it had not started yet. */
export async function takeOpenOff(id: number): Promise<{ ok: boolean; text: string }> {
  const admin = await requireUser('admin');
  const res = await dropOpen(admin.id, Number(id));
  revalidatePath('/admin/schedule');
  return res;
}

/** Admin: cancel or postpone one class from the list, and tell its students. */
export async function takeClassOff(id: number, how: OffHow, when: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireUser('admin');
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0 || !['cancelled', 'postponed', 'undecided'].includes(how)) return { ok: false, error: 'Bad request.' };
  const res = await takeOff(admin.id, n, how, String(when ?? ''), String(note ?? '').slice(0, 3000));
  revalidatePath('/admin/schedule');
  return res;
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

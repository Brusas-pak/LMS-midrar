'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';
import { cleanRows, dayPlan, matchAll, nextTitle, pickers, saveTimetable, setAskHour, stopTimetable, type DayPlan, type TimetableRow } from '@/lib/timetable';
import { waitingPlan } from '@/lib/whatsappAgent';
import type { Option } from '@/lib/scheduleCore';

export type Pickers = { batches: Option[]; subjects: Record<string, Option[]>; accounts: Option[] };
export type DayAnswer = { ok: true; plan: DayPlan; pick: Pickers; /** The same question is open on WhatsApp. */ asked: boolean } | { ok: false; error: string };

/** Admin: the classes read from a file (in the admin's browser), with the batch and subject found for each. Saves nothing. */
export async function matchTimetable(input: unknown): Promise<{ ok: true; rows: TimetableRow[]; pick: Pickers } | { ok: false; error: string }> {
  const admin = await requireUser('admin');
  const v = await hit('upload', admin.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const rows = cleanRows(input);
  if (!rows?.length) return { ok: false, error: 'No classes were found in this file.' };
  const found = await matchAll(rows);
  return { ok: true, rows: found, pick: await pickers(found) };
}

/** Admin: keep this timetable. The one before is put away, not deleted. */
export async function keepTimetable(name: string, input: unknown): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireUser('admin');
  const v = await hit('upload', admin.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const rows = cleanRows(input);
  if (!rows?.length) return { ok: false, error: 'The timetable has no classes. Add one, or choose the file again.' };
  const res = await saveTimetable(admin.id, String(name ?? ''), rows);
  revalidatePath('/admin/schedule', 'layout');
  return res;
}

/** Admin: stop suggesting classes. The timetable stays in the records. */
export async function dropTimetable(): Promise<{ ok: boolean }> {
  const admin = await requireUser('admin');
  await stopTimetable(admin.id);
  revalidatePath('/admin/schedule', 'layout');
  return { ok: true };
}

/** Admin: when the WhatsApp assistant asks: the evening before (eve) and on the day itself (day). 0 = it does not. */
export async function chooseAskHour(which: 'eve' | 'day', hour: number): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireUser('admin');
  const h = Number(hour);
  const [from, to] = which === 'day' ? [6, 16] : [9, 23];
  if ((which !== 'day' && which !== 'eve') || (h !== 0 && !(Number.isInteger(h) && h >= from && h <= to))) return { ok: false, error: 'Choose an hour from the list.' };
  await setAskHour(admin.id, which, h);
  revalidatePath('/admin/schedule/timetable');
  return { ok: true };
}

/** Admin: what the timetable says for a day. Changes nothing. */
export async function timetableDay(date: string): Promise<DayAnswer> {
  await requireUser('admin');
  const d = String(date ?? '');
  const far = Math.abs(Date.parse(`${d}T00:00:00Z`) - Date.now());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !(far < 120 * 86_400_000)) return { ok: false, error: 'Choose a day in the next three months.' };
  const [plan, waiting] = await Promise.all([dayPlan(d), waitingPlan()]);
  if (!plan) return { ok: false, error: 'No timetable is saved.' };
  // Asked on WhatsApp too: go on from the changes made there.
  const asked = waiting?.day === d;
  if (asked) plan.rows = waiting.rows;
  return { ok: true, plan, pick: await pickers(plan.rows), asked };
}

/** Admin: the name of the next class of a subject, when a line gets another batch or subject. */
export async function titleFor(subjectId: number, date: string, ta: boolean, topic: string): Promise<string> {
  await requireUser('admin');
  const id = Number(subjectId);
  if (!Number.isSafeInteger(id) || id <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return '';
  return nextTitle(id, date, ta === true, String(topic ?? '').slice(0, 100));
}

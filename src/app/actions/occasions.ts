'use server';

import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { cleanOccasion, type OccasionInput } from '@/lib/occasion';
import type { ActionResult } from './courses';

/** Saves an occasion. A new one is off: nothing shows until somebody switches it on. */
export async function saveOccasion(id: number | null, input: OccasionInput): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const c = cleanOccasion(input);
  if (!c.ok) return c;
  const v = c.value;
  const vals = [v.title, v.note, v.effect, v.link, v.button, v.starts, v.ends];
  const row = id === null
    ? await queryOne<{ id: string }>('INSERT INTO occasions (title, note, effect, link, button, starts, ends, created_by) VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8) RETURNING id', [...vals, admin.id])
    : await queryOne<{ id: string }>('UPDATE occasions SET title = $1, note = $2, effect = $3, link = $4, button = $5, starts = $6::date, ends = $7::date, updated_at = now() WHERE id = $8 AND NOT archived RETURNING id', [...vals, id]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, id === null ? 'create' : 'update', 'occasion', Number(row.id), { title: v.title });
  revalidatePath('/admin/website');
  return { ok: true, id: Number(row.id) };
}

export async function setOccasionOn(id: number, on: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!(await queryOne('UPDATE occasions SET visible = $2, updated_at = now() WHERE id = $1 AND NOT archived RETURNING id', [id, on === true]))) return { ok: false, error: 'Not found.' };
  await audit(admin.id, on === true ? 'show' : 'hide', 'occasion', id);
  revalidatePath('/admin/website');
  return { ok: true };
}

export async function archiveOccasion(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!(await queryOne('UPDATE occasions SET archived = true, visible = false, updated_at = now() WHERE id = $1 AND NOT archived RETURNING id', [id]))) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'archive', 'occasion', id);
  revalidatePath('/admin/website');
  return { ok: true };
}

'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { IMAGE_KEY, statFile } from '@/lib/storage';
import type { ActionResult } from './courses';

export type InitiativeInput = { title: string; summary: string; details: string; imageKey: string | null; linkUrl: string };

async function clean(input: InitiativeInput): Promise<{ ok: true; v: InitiativeInput } | { ok: false; error: string }> {
  const title = String(input.title || '').trim().replace(/\s+/g, ' ');
  if (!title || title.length > 120) return { ok: false, error: 'Write a title (up to 120 characters).' };
  const summary = String(input.summary || '').trim().slice(0, 300);
  const details = String(input.details || '').trim().slice(0, 5000);
  const imageKey = input.imageKey || null;
  if (imageKey && (!IMAGE_KEY.test(imageKey) || (await statFile(imageKey)) === null)) return { ok: false, error: 'Upload the picture again.' };
  let linkUrl = String(input.linkUrl || '').trim();
  if (linkUrl) {
    try {
      const u = new URL(linkUrl);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
      linkUrl = u.toString();
    } catch {
      return { ok: false, error: 'The link must start with https://' };
    }
  }
  return { ok: true, v: { title, summary, details, imageKey, linkUrl } };
}

function refresh() {
  revalidatePath('/admin/initiatives');
  revalidatePath('/dashboard');
}

export async function saveInitiative(id: number | null, input: InitiativeInput): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const c = await clean(input);
  if (!c.ok) return c;
  const { title, summary, details, imageKey, linkUrl } = c.v;
  if (id === null) {
    const row = await queryOne<{ id: string }>(
      `INSERT INTO initiatives (title, summary, details, image_key, link_url, created_by, sort)
       VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, COALESCE((SELECT MAX(sort) + 1 FROM initiatives), 0)) RETURNING id`,
      [title, summary, details, imageKey, linkUrl, admin.id]
    );
    await audit(admin.id, 'create', 'initiative', Number(row!.id), { title });
    refresh();
    return { ok: true, id: Number(row!.id) };
  }
  const row = await queryOne<{ id: string }>(
    `UPDATE initiatives SET title = $2, summary = $3, details = $4, image_key = $5, link_url = NULLIF($6, '')
      WHERE id = $1 AND NOT archived RETURNING id`,
    [id, title, summary, details, imageKey, linkUrl]
  );
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'update', 'initiative', id, { title });
  refresh();
  return { ok: true, id };
}

export async function setInitiativeVisible(id: number, visible: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE initiatives SET visible = $2 WHERE id = $1 AND NOT archived RETURNING id', [id, Boolean(visible)]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, visible ? 'show' : 'hide', 'initiative', id);
  refresh();
  return { ok: true };
}

export async function archiveInitiative(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE initiatives SET archived = true WHERE id = $1 AND NOT archived RETURNING id', [id]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'archive', 'initiative', id);
  refresh();
  return { ok: true };
}

export async function moveInitiative(id: number, dir: 'up' | 'down'): Promise<ActionResult> {
  await requireUser('admin');
  const rows = await query<{ id: string }>('SELECT id FROM initiatives WHERE NOT archived ORDER BY sort, id');
  const ids = rows.map((r) => Number(r.id));
  const i = ids.indexOf(id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  for (let k = 0; k < ids.length; k++) await query('UPDATE initiatives SET sort = $2 WHERE id = $1', [ids[k], k]);
  refresh();
  return { ok: true };
}

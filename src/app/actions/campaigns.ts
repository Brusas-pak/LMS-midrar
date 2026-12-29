'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { cleanCampaign, type CampaignData } from '@/lib/campaign';
import { IMAGE_KEY, statFile } from '@/lib/storage';
import type { ActionResult } from './courses';

export type CampaignInput = { title: string; imageKey: string | null; showUntil: string; data: CampaignData };

function refresh() {
  revalidatePath('/admin/website');
  revalidatePath('/dashboard');
}

/** Saves a campaign. A new one starts hidden, so the office can look at its page first. */
export async function saveCampaign(id: number | null, input: CampaignInput): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const title = String(input?.title ?? '').replace(/\s+/g, ' ').trim();
  if (title.length < 2 || title.length > 80) return { ok: false, error: 'Write a title (up to 80 characters).' };
  const imageKey = input.imageKey || null;
  if (imageKey && (!IMAGE_KEY.test(imageKey) || (await statFile(imageKey)) === null)) return { ok: false, error: 'Upload the picture again.' };
  const until = String(input.showUntil ?? '');
  if (until && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until)))) return { ok: false, error: 'Check the last day.' };
  const data = cleanCampaign(input.data);
  if (data.whatsapp && !/^[1-9]\d{8,14}$/.test(data.whatsapp)) return { ok: false, error: 'Write the WhatsApp number with its country code, like 92 331 4153322.' };
  const vals = [title, imageKey, until || null, JSON.stringify(data)];
  if (id === null) {
    const row = await queryOne<{ id: string }>(
      `INSERT INTO campaigns (title, image_key, show_until, data, created_by, sort) VALUES ($1, $2, $3::date, $4::jsonb, $5, COALESCE((SELECT MIN(sort) - 1 FROM campaigns), 0)) RETURNING id`,
      [...vals, admin.id]
    );
    await audit(admin.id, 'create', 'campaign', Number(row!.id), { title });
    refresh();
    return { ok: true, id: Number(row!.id) };
  }
  const row = await queryOne('UPDATE campaigns SET title = $1, image_key = $2, show_until = $3::date, data = $4::jsonb, updated_at = now() WHERE id = $5 AND NOT archived RETURNING id', [...vals, id]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'update', 'campaign', id, { title });
  refresh();
  return { ok: true, id };
}

export async function setCampaignVisible(id: number, visible: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!(await queryOne('UPDATE campaigns SET visible = $2 WHERE id = $1 AND NOT archived RETURNING id', [id, visible === true]))) return { ok: false, error: 'Not found.' };
  await audit(admin.id, visible === true ? 'show' : 'hide', 'campaign', id);
  refresh();
  return { ok: true };
}

export async function archiveCampaign(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!(await queryOne('UPDATE campaigns SET archived = true, visible = false WHERE id = $1 AND NOT archived RETURNING id', [id]))) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'archive', 'campaign', id);
  refresh();
  return { ok: true };
}

export async function moveCampaign(id: number, dir: 'up' | 'down'): Promise<ActionResult> {
  await requireUser('admin');
  const ids = (await query<{ id: string }>('SELECT id FROM campaigns WHERE NOT archived ORDER BY sort, id DESC')).map((r) => Number(r.id));
  const i = ids.indexOf(id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  for (let k = 0; k < ids.length; k++) await query('UPDATE campaigns SET sort = $2 WHERE id = $1', [ids[k], k]);
  refresh();
  return { ok: true };
}

'use server';

import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { HOME_KINDS, youtubeId, type HomeItem, type HomeKind } from '@/lib/homeContent';
import type { ActionResult } from './courses';

const clean = (v: unknown, max: number) => String(v ?? '').trim().replace(/[ \t]+/g, ' ').slice(0, max + 1);

/** Admin: add or change one question, review or video on the home page. Returns the row id. */
export async function saveHomeItem(kind: HomeKind, item: HomeItem): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const spec = HOME_KINDS[kind];
  if (!spec) return { ok: false, error: 'Unknown section.' };

  const title = clean(item?.title, spec.title.max);
  const body = clean(item?.body, spec.body?.max ?? 0);
  let extra = clean(item?.extra, 200);
  const rating = Math.round(Number(item?.rating ?? 5));
  const sort = Math.round(Number(item?.sort ?? 0));

  if (title.length < 1 || title.length > spec.title.max) return { ok: false, error: `${spec.title.label}: 1 to ${spec.title.max} characters.` };
  const hasVideo = kind === 'review' && Boolean(await queryOne('SELECT 1 FROM home_content WHERE id = $1 AND video_key IS NOT NULL', [Math.trunc(Number(item?.id)) || 0]));
  if (spec.body && ((body.length < spec.body.min && !hasVideo) || body.length > spec.body.max)) return { ok: false, error: `${spec.body.label}: ${spec.body.min} to ${spec.body.max} characters.` };
  if (kind === 'video') {
    const id = youtubeId(extra);
    if (!id) return { ok: false, error: 'Paste a YouTube link or video id.' };
    extra = id;
  } else if (kind === 'review') {
    if (extra.length > 80) return { ok: false, error: 'Course: at most 80 characters.' };
  } else extra = '';
  if (!Number.isInteger(rating) || rating < (kind === 'review' ? 0 : 1) || rating > 5) return { ok: false, error: 'Stars: up to 5.' };
  if (!Number.isFinite(sort) || Math.abs(sort) > 10000) return { ok: false, error: 'Order: a number up to 10000.' };
  const visible = item?.visible !== false;
  const values = [kind, title, spec.body ? body : '', extra, rating, sort, visible];

  let id = Number(item?.id) || 0;
  if (id) {
    const row = await queryOne<{ id: string }>(
      `UPDATE home_content SET title = $2, body = $3, extra = $4, rating = $5, sort = $6, visible = $7, updated_at = now()
        WHERE id = $8 AND kind = $1 AND NOT archived RETURNING id`,
      [...values, id]
    );
    if (!row) return { ok: false, error: 'This item is no longer there. Reload the page.' };
  } else {
    const count = await queryOne<{ n: string }>('SELECT count(*) AS n FROM home_content WHERE kind = $1 AND NOT archived', [kind]);
    if (Number(count?.n) >= 60) return { ok: false, error: 'This section is full (60 items). Archive some first.' };
    const row = await queryOne<{ id: string }>(
      'INSERT INTO home_content (kind, title, body, extra, rating, sort, visible) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      values
    );
    id = Number(row!.id);
  }
  await audit(admin.id, item?.id ? 'update' : 'create', 'home_content', id, { kind, title, visible });
  revalidatePath('/');
  revalidatePath('/admin/website');
  return { ok: true, id };
}

/** Admin: take an item off the site. It is archived and kept, never deleted. */
export async function archiveHomeItem(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne<{ kind: string; title: string }>(
    'UPDATE home_content SET archived = true, visible = false, updated_at = now() WHERE id = $1 AND NOT archived RETURNING kind, title',
    [Math.trunc(Number(id)) || 0]
  );
  if (!row) return { ok: false, error: 'This item is no longer there. Reload the page.' };
  await audit(admin.id, 'archive', 'home_content', Number(id), row);
  revalidatePath('/');
  revalidatePath('/admin/website');
  return { ok: true };
}


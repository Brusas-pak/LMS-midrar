'use server';

import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import type { ActionResult } from './courses';

/** A banner link may go to a page of this site ("/…") or to a web address (https://…). */
function cleanLink(raw: string): string | null {
  const link = raw.trim().slice(0, 500);
  if (!link) return '';
  if (/^\/(?!\/)[^\s]*$/.test(link)) return link;
  try {
    const u = new URL(link);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function done() {
  revalidatePath('/');
  revalidatePath('/admin/homepage');
}

export async function addBanner(key: string, title: string, link: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const { IMAGE_KEY, statFile } = await import('@/lib/storage');
  if (!IMAGE_KEY.test(key) || (await statFile(key)) === null) return { ok: false, error: 'Upload the picture again.' };
  const l = cleanLink(link);
  if (l === null) return { ok: false, error: 'The link must start with https:// or /' };
  const row = await queryOne<{ id: string }>(
    `INSERT INTO home_banners (image_key, title, link, sort, created_by)
     VALUES ($1, $2, $3, COALESCE((SELECT max(sort) + 1 FROM home_banners), 0), $4) RETURNING id`,
    [key, title.trim().slice(0, 150), l, admin.id]
  );
  await audit(admin.id, 'create', 'home_banner', Number(row!.id), { title });
  done();
  return { ok: true };
}

export async function updateBanner(id: number, title: string, link: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const l = cleanLink(link);
  if (l === null) return { ok: false, error: 'The link must start with https:// or /' };
  const row = await queryOne('UPDATE home_banners SET title = $2, link = $3 WHERE id = $1 AND NOT archived RETURNING id', [id, title.trim().slice(0, 150), l]);
  if (!row) return { ok: false, error: 'Banner not found.' };
  await audit(admin.id, 'update', 'home_banner', id, { title, link: l });
  done();
  return { ok: true };
}

export async function setBannerVisible(id: number, visible: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE home_banners SET visible = $2 WHERE id = $1 AND NOT archived RETURNING id', [id, visible]);
  if (!row) return { ok: false, error: 'Banner not found.' };
  await audit(admin.id, visible ? 'show' : 'hide', 'home_banner', id, {});
  done();
  return { ok: true };
}

/** Archived banners leave the home page and this list; the row stays in the database. */
export async function archiveBanner(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE home_banners SET archived = true WHERE id = $1 AND NOT archived RETURNING id', [id]);
  if (!row) return { ok: false, error: 'Banner not found.' };
  await audit(admin.id, 'archive', 'home_banner', id, {});
  done();
  return { ok: true };
}

export async function moveBanner(id: number, dir: 'up' | 'down'): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const me = await queryOne<{ sort: number }>('SELECT sort FROM home_banners WHERE id = $1 AND NOT archived', [id]);
  if (!me) return { ok: false, error: 'Banner not found.' };
  const other = await queryOne<{ id: string; sort: number }>(
    dir === 'up'
      ? 'SELECT id, sort FROM home_banners WHERE NOT archived AND (sort, id) < ($1, $2) ORDER BY sort DESC, id DESC LIMIT 1'
      : 'SELECT id, sort FROM home_banners WHERE NOT archived AND (sort, id) > ($1, $2) ORDER BY sort, id LIMIT 1',
    [me.sort, id]
  );
  if (!other) return { ok: true };
  // Give both distinct places, then swap them.
  const a = Math.min(me.sort, other.sort);
  const [mine, theirs] = dir === 'up' ? [a, a + 1] : [a + 1, a];
  await queryOne('UPDATE home_banners SET sort = $2 WHERE id = $1 RETURNING id', [id, mine]);
  await queryOne('UPDATE home_banners SET sort = $2 WHERE id = $1 RETURNING id', [Number(other.id), theirs]);
  await audit(admin.id, 'move', 'home_banner', id, { dir });
  done();
  return { ok: true };
}


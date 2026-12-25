'use server';

import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { IMAGE_KEY, statFile } from '@/lib/storage';
import type { ActionResult } from './courses';

export type BlogInput = { title: string; category: string; author: string; excerpt: string; body: string; imageKey: string | null; date: string; visible: boolean };

const line = (v: unknown, max: number) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const slugOf = (t: string) =>
  t.toLowerCase().normalize('NFKD').replace(/[̀-ͯ'’]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 90).replace(/^-+|-+$/g, '') || 'blog';

function refresh() {
  revalidatePath('/admin/website');
  revalidatePath('/');
  revalidatePath('/blog');
  revalidatePath('/blog/[slug]', 'page');
}

/** Admin: one post with its full text, for the editor. */
export async function readBlog(id: number): Promise<BlogInput | null> {
  await requireUser('admin');
  const r = await queryOne<{ title: string; category: string; author: string; excerpt: string; body: string; image_key: string | null; day: string; visible: boolean }>(
    `SELECT title, category, author, excerpt, body, image_key, to_char(published_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') AS day, visible
       FROM blog_posts WHERE id = $1 AND NOT archived`,
    [Math.trunc(Number(id)) || 0]
  );
  return r && { title: r.title, category: r.category, author: r.author, excerpt: r.excerpt, body: r.body, imageKey: r.image_key, date: r.day, visible: r.visible };
}

export async function saveBlog(id: number | null, input: BlogInput): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const title = line(input?.title, 200);
  if (title.length < 3) return { ok: false, error: 'Write a title (3 to 200 characters).' };
  const category = line(input.category, 60);
  const author = line(input.author, 80);
  const excerpt = line(input.excerpt, 400);
  const body = String(input.body ?? '').replace(/\r\n/g, '\n').trim();
  if (body.length < 20) return { ok: false, error: 'Write the blog itself (at least 20 characters).' };
  if (body.length > 120000) return { ok: false, error: 'This blog is too long (120,000 characters at most).' };
  const imageKey = input.imageKey || null;
  if (imageKey && (!IMAGE_KEY.test(imageKey) || (await statFile(imageKey)) === null)) return { ok: false, error: 'Upload the picture again.' };
  const date = String(input.date ?? '');
  if (!/^20\d\d-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return { ok: false, error: 'Choose a correct date.' };
  const visible = Boolean(input.visible);

  let postId = id;
  if (id === null) {
    // The address of a post is made once, from its title, and stays the same when the title is changed later.
    const base = slugOf(title);
    for (let n = 1; n <= 50 && postId === null; n++) {
      const row = await queryOne<{ id: string }>(
        `INSERT INTO blog_posts (slug, title, category, author, excerpt, body, image_key, published_at, visible, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,($8 || ' 00:00:00+05')::timestamptz,$9,$10) ON CONFLICT (slug) DO NOTHING RETURNING id`,
        [n === 1 ? base : `${base}-${n}`, title, category, author, excerpt, body, imageKey, date, visible, admin.id]
      );
      if (row) postId = Number(row.id);
    }
    if (postId === null) return { ok: false, error: 'Many blogs have this title. Change it a little.' };
  } else {
    const row = await queryOne(
      `UPDATE blog_posts SET title = $2, category = $3, author = $4, excerpt = $5, body = $6, image_key = $7, visible = $9, updated_at = now(),
              published_at = CASE WHEN to_char(published_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') = $8 THEN published_at ELSE ($8 || ' 00:00:00+05')::timestamptz END
        WHERE id = $1 AND NOT archived RETURNING id`,
      [id, title, category, author, excerpt, body, imageKey, date, visible]
    );
    if (!row) return { ok: false, error: 'This blog is no longer there. Reload the page.' };
  }
  await audit(admin.id, id === null ? 'create' : 'update', 'blog_post', postId!, { title, visible });
  refresh();
  return { ok: true, id: postId! };
}

export async function setBlogVisible(id: number, visible: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE blog_posts SET visible = $2, updated_at = now() WHERE id = $1 AND NOT archived RETURNING id', [Math.trunc(Number(id)) || 0, Boolean(visible)]);
  if (!row) return { ok: false, error: 'This blog is no longer there. Reload the page.' };
  await audit(admin.id, visible ? 'show' : 'hide', 'blog_post', Number(id));
  refresh();
  return { ok: true };
}

/** The Delete button takes a post off the website; the row is kept, so Restore brings it back. */
export async function setBlogDeleted(id: number, deleted: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne('UPDATE blog_posts SET archived = $2, updated_at = now() WHERE id = $1 AND archived <> $2 RETURNING id', [Math.trunc(Number(id)) || 0, Boolean(deleted)]);
  if (!row) return { ok: false, error: 'This blog is no longer there. Reload the page.' };
  await audit(admin.id, deleted ? 'archive' : 'restore', 'blog_post', Number(id));
  refresh();
  return { ok: true };
}

import 'server-only';
import { query, queryOne } from '@/lib/db';

export type BlogCard = { id: number; slug: string; title: string; excerpt: string; category: string; date: string; file: string | null };
type Row = { id: string; slug: string; title: string; excerpt: string; category: string; published_at: Date | string; image_key: string | null };

/** What anyone may read: switched on, not deleted, and its date has come. */
export const PUBLIC_POST = 'visible AND NOT archived AND published_at <= now()';
export const PAGE_SIZE = 12;

const COLS = 'id, slug, title, excerpt, category, published_at, image_key';
export const blogDay = (d: Date | string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' });
const card = (r: Row): BlogCard => ({
  id: Number(r.id), slug: r.slug, title: r.title, excerpt: r.excerpt, category: r.category, date: blogDay(r.published_at),
  file: r.image_key ? r.image_key.replace(/^images\//, '') : null,
});

export async function latestPosts(limit = 3) {
  return (await query<Row>(`SELECT ${COLS} FROM blog_posts WHERE ${PUBLIC_POST} ORDER BY published_at DESC, id DESC LIMIT $1`, [limit])).map(card);
}

export async function relatedPosts(id: number, category: string) {
  return (
    await query<Row>(`SELECT ${COLS} FROM blog_posts WHERE ${PUBLIC_POST} AND id <> $1 ORDER BY (category = $2) DESC, published_at DESC, id DESC LIMIT 3`, [id, category])
  ).map(card);
}

export async function blogCategories() {
  const rows = await query<{ category: string; n: string }>(`SELECT category, count(*) AS n FROM blog_posts WHERE ${PUBLIC_POST} AND category <> '' GROUP BY category ORDER BY count(*) DESC, category LIMIT 30`);
  return rows.map((r) => ({ name: r.category, n: Number(r.n) }));
}

export async function listPosts(o: { category: string; find: string; page: number }) {
  // The search words are plain text: %, _ and \ typed by a visitor are not wildcards.
  const like = o.find ? `%${o.find.replace(/[\\%_]/g, '\\$&')}%` : null;
  const where = `${PUBLIC_POST} AND ($1::text IS NULL OR category = $1) AND ($2::text IS NULL OR title ILIKE $2 OR excerpt ILIKE $2)`;
  const args = [o.category || null, like];
  const [rows, total] = await Promise.all([
    query<Row>(`SELECT ${COLS} FROM blog_posts WHERE ${where} ORDER BY published_at DESC, id DESC LIMIT $3 OFFSET $4`, [...args, PAGE_SIZE, (o.page - 1) * PAGE_SIZE]),
    queryOne<{ n: string }>(`SELECT count(*) AS n FROM blog_posts WHERE ${where}`, args),
  ]);
  return { posts: rows.map(card), total: Number(total?.n ?? 0) };
}

export async function postBySlug(slug: string) {
  if (!/^[a-z0-9-]{1,160}$/.test(slug)) return null;
  const r = await queryOne<Row & { body: string; author: string }>(`SELECT ${COLS}, body, author FROM blog_posts WHERE slug = $1 AND ${PUBLIC_POST}`, [slug]);
  return r ? { ...card(r), body: r.body, author: r.author } : null;
}

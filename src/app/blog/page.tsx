import { Suspense } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { PublicFooter, PublicHeader } from '../PublicFrame';
import { BlogCards } from '@/components/BlogCards';
import { blogCategories, listPosts, PAGE_SIZE } from '@/lib/blog';

export const metadata = { title: 'Blogs', description: 'Islamic guidance, history, Arabic lessons and teachings from Al Midrar Institute.' };

const one = (v: string | string[] | undefined, max: number) => String(Array.isArray(v) ? v[0] : (v ?? '')).trim().slice(0, max);

async function Posts({ searchParams }: PageProps<'/blog'>) {
  const sp = await searchParams;
  const category = one(sp.category, 80);
  const find = one(sp.find, 80);
  const page = Math.min(500, Math.max(1, Math.trunc(Number(one(sp.page, 5))) || 1));
  const [cats, { posts, total }] = await Promise.all([blogCategories(), listPosts({ category, find, page })]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const url = (o: { category?: string; page?: number }) => {
    const q = new URLSearchParams();
    const c = o.category ?? category;
    if (c) q.set('category', c);
    if (find) q.set('find', find);
    if (o.page && o.page > 1) q.set('page', String(o.page));
    return `/blog${q.size ? `?${q}` : ''}`;
  };
  const chip = (on: boolean) => `inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-semibold ${on ? 'border-brand bg-brand text-night' : 'border-line bg-surface hover:border-brand'}`;
  return (
    <>
      <form action="/blog" role="search" className="mb-5 flex max-w-md gap-2">
        {category && <input type="hidden" name="category" value={category} />}
        <label className="relative flex-1">
          <span className="sr-only">Search the blogs</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" name="find" defaultValue={find} maxLength={80} placeholder="Search the blogs" className="input pl-9" />
        </label>
        <button className="btn-primary">Search</button>
      </form>
      <nav aria-label="Blog categories" className="-mx-4 mb-8 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        <Link href={find ? `/blog?${new URLSearchParams({ find })}` : '/blog'} aria-current={!category ? 'page' : undefined} className={chip(!category)}>All</Link>
        {cats.map((c) => (
          <Link key={c.name} href={url({ category: c.name })} aria-current={c.name === category ? 'page' : undefined} className={chip(c.name === category)}>
            {c.name} <span className="ml-1.5 text-xs opacity-70">{c.n}</span>
          </Link>
        ))}
      </nav>
      {posts.length ? <BlogCards posts={posts} /> : (
        <p className="card p-10 text-center text-muted">
          {find || category ? <>Nothing found here. <Link href="/blog" className="font-semibold text-brand-dark underline">See all blogs</Link></> : 'Blogs will appear here soon.'}
        </p>
      )}
      {pages > 1 && (
        <nav aria-label="Pages" className="mt-10 flex items-center justify-center gap-4 text-sm font-semibold">
          {page > 1 && <Link href={url({ page: page - 1 })} className="btn-ghost">Newer</Link>}
          <span className="text-muted">Page {Math.min(page, pages)} of {pages}</span>
          {page < pages && <Link href={url({ page: page + 1 })} className="btn-ghost">Older</Link>}
        </nav>
      )}
    </>
  );
}

export default function BlogPage(props: PageProps<'/blog'>) {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <main>
        <section className="bg-night text-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h1 className="text-4xl font-extrabold tracking-tight">Blogs</h1>
            <p className="mt-3 max-w-2xl text-white/70">Islamic guidance, history, Arabic lessons and teachings, written for everyday life.</p>
          </div>
        </section>
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <Suspense fallback={<div className="h-[70vh] animate-pulse rounded-2xl bg-surface" />}>
            <Posts {...props} />
          </Suspense>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

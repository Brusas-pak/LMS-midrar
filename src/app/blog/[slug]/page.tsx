import { cache, Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { PublicFooter, PublicHeader } from '../../PublicFrame';
import { BlogBody, headings } from '@/components/BlogBody';
import { BlogCards } from '@/components/BlogCards';
import { postBySlug, relatedPosts } from '@/lib/blog';

const load = cache(postBySlug);

export async function generateMetadata({ params }: PageProps<'/blog/[slug]'>): Promise<Metadata> {
  const p = await load((await params).slug);
  return p ? { title: p.title, description: p.excerpt } : { title: 'Blogs' };
}

async function Post({ params }: PageProps<'/blog/[slug]'>) {
  const p = await load((await params).slug);
  if (!p) notFound();
  const parts = headings(p.body);
  const more = await relatedPosts(p.id, p.category);
  const minutes = Math.max(1, Math.round(p.body.split(/\s+/).length / 200));
  return (
    <>
      <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link href="/blog" className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-brand-dark"><ChevronLeft size={16} /> All blogs</Link>
        {p.category && <p className="text-sm font-bold text-brand-dark">{p.category}</p>}
        <h1 dir="auto" className="mt-1 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{p.title}</h1>
        <p className="mt-3 text-sm text-muted">{[p.author, p.date, `${minutes} min read`].filter(Boolean).join(' · ')}</p>
        {p.file && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/blog/${p.id}/${p.file}`} alt="" className="mt-6 w-full rounded-2xl" />
        )}
        {parts.length > 2 && !parts.some((t) => /^table of contents/i.test(t)) && (
          <details className="card mt-6 p-4">
            <summary className="cursor-pointer font-semibold">In this blog</summary>
            <ol className="mt-3 list-decimal space-y-1.5 ps-6 text-sm">
              {parts.map((t, i) => <li key={i}><a href={`#part-${i + 1}`} className="hover:text-brand-dark hover:underline">{t}</a></li>)}
            </ol>
          </details>
        )}
        <div className="mt-8"><BlogBody id={p.id} body={p.body} /></div>
      </article>
      {more.length > 0 && (
        <section className="border-t border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <h2 className="mb-6 text-2xl font-bold tracking-tight">Read next</h2>
            <BlogCards posts={more} />
          </div>
        </section>
      )}
    </>
  );
}

/** One blog post. Only posts switched on in Website settings open. */
export default function BlogPostPage(props: PageProps<'/blog/[slug]'>) {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <main>
        <Suspense fallback={<div className="mx-auto h-[70vh] max-w-3xl animate-pulse px-4 py-10" />}>
          <Post {...props} />
        </Suspense>
      </main>
      <PublicFooter />
    </div>
  );
}

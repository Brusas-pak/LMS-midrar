import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { BatchCover } from './BatchCover';
import type { BlogCard } from '@/lib/blog';

/** Grid of blog cards: picture, category, title, a few words and the date. */
export function BlogCards({ posts }: { posts: BlogCard[] }) {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((p) => (
        <li key={p.id}>
          <Link href={`/blog/${p.slug}`} className="card group flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="grid aspect-[16/9] place-items-center overflow-hidden bg-brand-soft text-brand">
              {p.file ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/blog/${p.id}/${p.file}`} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
              ) : (
                <BatchCover id={p.id} title="" className="h-full w-full" />
              )}
            </div>
            <div className="flex flex-1 flex-col p-5">
              {p.category && <p className="text-xs font-bold text-brand-dark">{p.category}</p>}
              <h3 dir="auto" className="mt-1 line-clamp-2 text-lg font-bold leading-snug tracking-tight">{p.title}</h3>
              {p.excerpt && <p dir="auto" className="mt-1.5 line-clamp-3 text-sm text-muted">{p.excerpt}</p>}
              <p className="mt-auto flex items-center justify-between pt-4 text-xs text-muted">
                {p.date}
                <span className="flex items-center gap-1 font-semibold text-brand-dark">Read <ArrowRight size={14} aria-hidden /></span>
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

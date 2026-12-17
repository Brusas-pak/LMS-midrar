import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ExternalLink, HeartHandshake } from 'lucide-react';
import { queryOne } from '@/lib/db';
import { PublicFooter, PublicHeader } from '../../PublicFrame';

export const metadata = { title: 'Welfare initiative' };

/** Public page of one welfare initiative. Only initiatives switched on in Website settings are shown. */
async function Content({ params }: PageProps<'/welfare/[id]'>) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const w = await queryOne<{ title: string; summary: string; details: string; image_key: string | null; link_url: string | null }>(
    'SELECT title, summary, details, image_key, link_url FROM initiatives WHERE id = $1 AND visible AND NOT archived',
    [id]
  );
  if (!w) notFound();
  return (
    <article className="rise mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link href="/#welfare" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Welfare
      </Link>
      <div className="card overflow-hidden">
        {w.image_key ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/welfare/${id}`} alt="" className="max-h-96 w-full object-cover" />
        ) : (
          <div className="grid h-40 place-items-center bg-brand-soft text-brand">
            <HeartHandshake size={44} />
          </div>
        )}
        <div className="p-6">
          <h1 className="text-2xl font-bold tracking-tight">{w.title}</h1>
          {w.summary && <p className="mt-1 text-muted">{w.summary}</p>}
          {w.details && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">{w.details}</p>}
          {w.link_url && /^https?:\/\//i.test(w.link_url) && (
            <a href={w.link_url} target="_blank" rel="noopener noreferrer" className="btn-primary mt-6">
              Learn more <ExternalLink size={15} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export default function WelfarePage(props: PageProps<'/welfare/[id]'>) {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <Suspense fallback={<div className="mx-auto h-[60vh] max-w-3xl animate-pulse px-4 py-10" />}>
        <Content {...props} />
      </Suspense>
      <PublicFooter />
    </div>
  );
}

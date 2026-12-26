import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, Layers } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { openableBatch } from '@/lib/access';
import { query } from '@/lib/db';
import { deckCards, deckSizes } from '@/lib/flashcards';
import { CardEditor } from './CardEditor';

export const metadata = { title: 'Flashcards' };

async function Content({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ subject?: string }> }) {
  const user = await requireUser('admin', 'trainer');
  const id = Number((await params).id);
  const batch = Number.isInteger(id) ? await openableBatch(user, id) : null;
  if (!batch) notFound();
  const subjects = await query<{ id: string; title: string }>('SELECT id, title FROM subjects WHERE batch_id = $1 AND NOT archived ORDER BY sort, id', [id]);
  const want = Number((await searchParams).subject);
  const current = subjects.find((s) => Number(s.id) === want) ?? subjects[0];
  const sizes = await deckSizes(id);
  const cards = current ? await deckCards(Number(current.id)) : [];
  return (
    <div className="space-y-4">
      <Link href={`/admin/batches/${id}`} className="site-only inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {batch.course} · {batch.title}
      </Link>
      <div>
        <h1 className="site-only flex items-center gap-2 text-xl font-bold tracking-tight"><Layers size={20} className="text-brand" /> Flashcards</h1>
        <p className="text-sm text-muted">A deck for each subject. Students flip each card and say whether they knew it; cards they know come back later (1, 3, 7, 14, 30 days).</p>
      </div>
      {subjects.length === 0 ? (
        <p className="card p-6 text-sm text-muted">Add a subject to this batch first.</p>
      ) : (
        <>
          <nav className="flex flex-wrap gap-1.5" aria-label="Subjects">
            {subjects.map((s) => {
              const on = s.id === current?.id;
              return (
                <Link key={s.id} href={`/admin/batches/${id}/cards?subject=${s.id}`} aria-current={on ? 'page' : undefined}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${on ? 'bg-brand text-white' : 'bg-brand/10 text-brand-dark hover:bg-brand/20'}`}>
                  {s.title} <span className={on ? 'text-white/80' : 'text-muted'}>{sizes.get(Number(s.id)) ?? 0}</span>
                </Link>
              );
            })}
          </nav>
          {current && <CardEditor key={current.id} subjectId={Number(current.id)} cards={cards} />}
        </>
      )}
    </div>
  );
}

export default function CardsPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ subject?: string }> }) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Content {...props} />
    </Suspense>
  );
}

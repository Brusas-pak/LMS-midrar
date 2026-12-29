import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ChevronLeft, Layers } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { StudentShell } from '@/components/StudentShell';
import { studyDeck, subjectFor } from '@/lib/flashcards';
import { Study } from './Study';

export const metadata = { title: 'Flashcards' };

async function Content({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ subject?: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (user.role !== 'student') redirect(`/admin/batches/${encodeURIComponent(String(id))}/cards`);
  const subject = await subjectFor(user, Number((await searchParams).subject));
  if (!subject || subject.batchId !== id) notFound();
  const deck = await studyDeck(user.id, subject.id);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link href={`/learn/${id}?subject=${subject.id}`} className="site-only inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Back to course
      </Link>
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight"><Layers size={20} className="text-brand" /> Flashcards · {subject.title}</h1>
        <p className="text-sm text-muted">
          {deck.total} cards · {deck.known} learnt well · {deck.due + deck.fresh} waiting now
        </p>
      </div>
      {deck.total === 0 ? (
        <p className="card p-6 text-sm text-muted">No cards in this subject yet.</p>
      ) : (
        <Study cards={deck.queue} />
      )}
    </div>
  );
}

export default function CardsPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ subject?: string }> }) {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="cards" />}>
        <Content {...props} />
      </Suspense>
    </StudentShell>
  );
}

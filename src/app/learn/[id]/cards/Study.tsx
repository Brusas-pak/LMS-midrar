'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, RotateCcw } from 'lucide-react';
import { answerFlashcard } from '@/app/actions/flashcards';

type Card = { id: number; front: string; back: string };

/**
 * One card at a time: tap to flip, then "Review again" (it comes back at the end of this round) or "I know it".
 * Each answer is saved straight away, so leaving halfway loses nothing.
 */
export function Study({ cards }: { cards: Card[] }) {
  const router = useRouter();
  const [queue, setQueue] = useState(cards);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [again, setAgain] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const card = queue[0];

  const answer = async (ok: boolean) => {
    if (!card || busy) return;
    setBusy(true);
    setError('');
    const r = await answerFlashcard(card.id, ok).catch(() => ({ ok: false, error: 'No connection. Try again.' }));
    setBusy(false);
    if (!r.ok) return setError(r.error || 'Could not save. Try again.');
    if (ok) setKnown((n) => n + 1);
    else setAgain((n) => n + 1);
    setFlipped(false);
    setQueue((q) => (ok ? q.slice(1) : [...q.slice(1), q[0]]));
  };

  if (!card) {
    return (
      <div className="card p-8 text-center">
        <p className="text-lg font-bold tracking-tight">{cards.length ? 'Round done' : 'Nothing to review now'}</p>
        <p className="mt-1 text-sm text-muted">
          {cards.length ? `You knew ${known} cards${again ? `, and went over ${again} again` : ''}. ` : ''}
          Cards you know come back after a few days, so they stay in memory.
        </p>
        <button type="button" className="btn-ghost mt-4" onClick={() => router.refresh()}>Check for more</button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted" aria-live="polite">{queue.length} left in this round · {known} known</p>
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        aria-label={flipped ? 'Show the question' : 'Show the answer'}
        className="block w-full [perspective:1200px]"
      >
        <span
          className={`relative block min-h-64 transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none ${flipped ? '[transform:rotateY(180deg)]' : ''}`}
        >
          <span className="card absolute inset-0 grid place-items-center p-6 [backface-visibility:hidden]">
            <span className="text-center text-xl font-semibold whitespace-pre-line" dir="auto">{card.front}</span>
            <span className="absolute bottom-3 text-xs text-muted">Tap to see the answer</span>
          </span>
          <span className="card absolute inset-0 grid place-items-center border-brand/40 bg-brand/5 p-6 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <span className="text-center text-lg whitespace-pre-line" dir="auto">{card.back}</span>
          </span>
        </span>
      </button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className={`grid grid-cols-2 gap-2 transition-opacity ${flipped ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!flipped}>
        <button type="button" className="btn-ghost justify-center" disabled={busy || !flipped} onClick={() => answer(false)}>
          <RotateCcw size={15} /> Review again
        </button>
        <button type="button" className="btn-primary justify-center" disabled={busy || !flipped} onClick={() => answer(true)}>
          <Check size={15} /> I know it
        </button>
      </div>
    </div>
  );
}

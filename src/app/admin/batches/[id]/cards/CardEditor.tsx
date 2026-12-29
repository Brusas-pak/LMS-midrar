'use client';

import { removeRow } from '@/lib/removeRow';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { EyeOff, Pencil, Plus } from 'lucide-react';
import { addFlashcards, editFlashcard, hideFlashcard } from '@/app/actions/flashcards';

type Card = { id: number; front: string; back: string };

/** "question | answer" per line. Lines without a "|" are skipped. */
function parseLines(text: string) {
  return text
    .split(/\r?\n/)
    .map((l) => l.split('|'))
    .filter((p) => p.length >= 2)
    .map(([front, ...rest]) => ({ front: front.trim(), back: rest.join('|').trim() }))
    .filter((p) => p.front && p.back);
}

export function CardEditor({ subjectId, cards }: { subjectId: number; cards: Card[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [bulk, setBulk] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [ef, setEf] = useState('');
  const [eb, setEb] = useState('');
  const parsed = parseLines(bulk);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; added?: number }>, done: (r: { added?: number }) => string, after?: () => void) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      if (!r.ok) return setMsg({ ok: false, text: r.error || 'Could not save.' });
      setMsg({ ok: true, text: done(r) });
      after?.();
      router.refresh();
    });

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="card p-4">
        <h2 className="mb-2 text-sm font-bold tracking-tight">{cards.length} cards</h2>
        {cards.length === 0 ? (
          <p className="text-sm text-muted">No cards yet. Add the first one on the right.</p>
        ) : (
          <ol className="divide-y divide-line">
            {cards.map((c, i) =>
              editId === c.id ? (
                <li key={c.id} className="space-y-2 py-3">
                  <textarea className="input min-h-16 text-sm" dir="auto" maxLength={500} value={ef} onChange={(e) => setEf(e.target.value)} aria-label="Front" />
                  <textarea className="input min-h-16 text-sm" dir="auto" maxLength={1000} value={eb} onChange={(e) => setEb(e.target.value)} aria-label="Back" />
                  <div className="flex gap-2">
                    <button type="button" className="btn-primary py-1.5 text-xs" disabled={pending}
                      onClick={() => run(() => editFlashcard(c.id, ef, eb), () => 'Card saved.', () => setEditId(null))}>Save</button>
                    <button type="button" className="btn-ghost py-1.5 text-xs" onClick={() => setEditId(null)}>Cancel</button>
                  </div>
                </li>
              ) : (
                <li key={c.id} className="flex items-start gap-3 py-3">
                  <span className="mt-0.5 w-6 shrink-0 text-xs text-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold whitespace-pre-line" dir="auto">{c.front}</p>
                    <p className="mt-1 whitespace-pre-line text-muted" dir="auto">{c.back}</p>
                  </div>
                  <button type="button" className="btn-ghost px-2 py-1 text-xs" aria-label="Edit card" onClick={() => { setEditId(c.id); setEf(c.front); setEb(c.back); }}>
                    <Pencil size={13} />
                  </button>
                  <button type="button" className="btn-ghost px-2 py-1 text-xs" aria-label="Hide card" disabled={pending}
                    onClick={(e) => { const at = e.currentTarget; run(() => removeRow(at, { title: 'Hide this card?', text: 'Students will not see it any more.', word: 'Hide' }, () => hideFlashcard(c.id)), () => 'Card hidden.'); }}>
                    <EyeOff size={13} />
                  </button>
                </li>
              )
            )}
          </ol>
        )}
      </section>

      <div className="space-y-4">
        <section className="card space-y-2 p-4">
          <h2 className="text-sm font-bold tracking-tight">Add a card</h2>
          <textarea className="input min-h-16 text-sm" dir="auto" maxLength={500} placeholder="Front: the question or word" value={front} onChange={(e) => setFront(e.target.value)} />
          <textarea className="input min-h-16 text-sm" dir="auto" maxLength={1000} placeholder="Back: the answer or meaning" value={back} onChange={(e) => setBack(e.target.value)} />
          <button type="button" className="btn-primary py-1.5" disabled={pending || !front.trim() || !back.trim()}
            onClick={() => run(() => addFlashcards(subjectId, [{ front, back }]), () => 'Card added.', () => { setFront(''); setBack(''); })}>
            <Plus size={15} /> Add card
          </button>
        </section>
        <section className="card space-y-2 p-4">
          <h2 className="text-sm font-bold tracking-tight">Add many at once</h2>
          <p className="text-xs text-muted">One card per line: question | answer (up to 200).</p>
          <textarea className="input min-h-32 font-mono text-xs" dir="auto" placeholder={'كتاب | book\nWhat is wudu? | Ritual washing before salah'} value={bulk} onChange={(e) => setBulk(e.target.value)} />
          <button type="button" className="btn-ghost py-1.5" disabled={pending || parsed.length === 0}
            onClick={() => run(() => addFlashcards(subjectId, parsed), (r) => `${r.added ?? 0} cards added.`, () => setBulk(''))}>
            Add {parsed.length || ''} cards
          </button>
        </section>
        {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
      </div>
    </div>
  );
}

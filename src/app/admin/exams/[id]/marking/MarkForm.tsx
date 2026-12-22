'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RichText } from '@/components/RichText';
import { markWrittenAnswers } from '@/app/actions/exams';

type Item = { id: string; prompt: string; model: string; max: number; answer: string; given: number | null };

/** Marks for the written answers of one attempt. A blank answer can only get 0, and the server checks every number again. */
export function MarkForm({ attemptId, items }: { attemptId: number; items: Item[] }) {
  const router = useRouter();
  const [marks, setMarks] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((q) => [q.id, q.given !== null ? String(q.given) : q.answer.trim() ? '' : '0']))
  );
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = () => {
    const out: Record<string, number> = {};
    for (const q of items) {
      const v = marks[q.id]?.trim();
      if (v === '' || v === undefined) continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > q.max) return setMsg({ ok: false, text: `Marks must be a whole number from 0 to ${q.max}.` });
      out[q.id] = n;
    }
    if (!Object.keys(out).length) return setMsg({ ok: false, text: 'Give marks to at least one answer.' });
    start(async () => {
      const r = await markWrittenAnswers(attemptId, out);
      setMsg(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      {items.map((q, i) => (
        <div key={q.id} className="rounded-xl border border-line p-4">
          <p dir="auto" className="whitespace-pre-line text-sm font-medium">
            <span className="me-1 text-muted">Q{i + 1}.</span> <RichText text={q.prompt} />
          </p>
          <p dir="auto" className="mt-2 whitespace-pre-line rounded-lg bg-paper/60 px-3 py-2 text-sm">
            {q.answer.trim() ? q.answer : <span className="text-muted">No answer written.</span>}
          </p>
          {q.model && (
            <details className="mt-2 text-xs text-muted">
              <summary className="cursor-pointer font-semibold">Model answer</summary>
              <p dir="auto" className="mt-1 whitespace-pre-line">{q.model}</p>
            </details>
          )}
          <label className="mt-3 flex items-center gap-2 text-xs text-muted">
            Marks
            <input
              type="number"
              min={0}
              max={q.max}
              step={1}
              inputMode="numeric"
              aria-label={`Marks for question ${i + 1}`}
              className="input w-20 py-1.5"
              value={marks[q.id] ?? ''}
              onChange={(e) => setMarks({ ...marks, [q.id]: e.target.value })}
            />
            of {q.max}
          </label>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <button type="button" className="btn-primary py-1.5" disabled={pending} onClick={save}>
          {pending ? 'Saving…' : 'Save marks'}
        </button>
        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status">{msg.text}</p>}
      </div>
    </div>
  );
}

'use client';
import { RichText, SIZE_CLASS, type QuestionStyle } from '@/components/RichText';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Clock } from 'lucide-react';
import { saveAnswer, startAttempt, submitAttempt } from '@/app/actions/exams';

type Q = { id: number; kind: 'single' | 'multi' | 'truefalse'; prompt: string; options: string[]; marks: number; promptTr: string | null; optionsTr: string[] | null; style: QuestionStyle };

export function StartButton({ examId, label }: { examId: number; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  return (
    <>
      <button
        type="button"
        className="btn-primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError('');
            const r = await startAttempt(examId);
            if (r.ok) router.refresh();
            else setError(r.error);
          })
        }
      >
        {pending ? 'Starting…' : label}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </>
  );
}

/**
 * The timer only shows the deadline the server fixed; the server refuses answers after it either way.
 * The clock offset makes a wrong phone clock harmless.
 */
export function ExamRunner({
  attemptId, deadline, serverNow, questions, saved,
}: {
  attemptId: number; deadline: number; serverNow: number; questions: Q[]; saved: Record<string, number[]>;
}) {
  const router = useRouter();
  const offset = useRef(0);
  const [answers, setAnswers] = useState<Record<string, number[]>>(saved);
  const [left, setLeft] = useState(() => Math.max(0, deadline - serverNow));
  const [status, setStatus] = useState<Record<number, 'saving' | 'saved' | 'error'>>({});
  const [msg, setMsg] = useState('');
  const [submitting, start] = useTransition();
  const finished = useRef(false);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    start(async () => {
      await submitAttempt(attemptId);
      router.refresh();
    });
  };

  useEffect(() => {
    offset.current = serverNow - Date.now();
    const t = setInterval(() => {
      const ms = Math.max(0, deadline - (Date.now() + offset.current));
      setLeft(ms);
      if (ms === 0) {
        clearInterval(t);
        finish();
      }
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline, serverNow]);

  const pick = (q: Q, i: number) => {
    if (finished.current) return;
    const cur = answers[q.id] ?? [];
    const next = q.kind === 'multi' ? (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]) : [i];
    setAnswers((a) => ({ ...a, [q.id]: next }));
    setStatus((s) => ({ ...s, [q.id]: 'saving' }));
    saveAnswer(attemptId, q.id, next).then((r) => {
      setStatus((s) => ({ ...s, [q.id]: r.ok ? 'saved' : 'error' }));
      if (!r.ok) {
        setMsg(r.error);
        if (/Time is up|closed/.test(r.error)) {
          finished.current = true;
          router.refresh();
        }
      }
    });
  };

  const answered = questions.filter((q) => (answers[q.id] ?? []).length > 0).length;
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);
  const low = left < 60_000;

  return (
    <div className="pb-24">
      <div className="sticky top-16 z-10 -mx-4 mb-4 flex items-center justify-between gap-3 border-b border-line bg-white/90 px-4 py-2.5 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <span className="text-sm text-muted">
          {answered}/{questions.length} answered
        </span>
        <span className={`flex items-center gap-1.5 font-mono text-lg font-bold tabular-nums ${low ? 'text-red-600' : ''}`}>
          <Clock size={18} /> {String(mm).padStart(2, '0')}:{String(ss).padStart(2, '0')}
        </span>
      </div>
      {msg && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>}

      <ol className="space-y-4">
        {questions.map((q, n) => {
          const mine = answers[q.id] ?? [];
          return (
            <li key={q.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p dir={q.style.dir} className={`whitespace-pre-line font-medium ${SIZE_CLASS[q.style.size]}`}>
                    <span className="me-1 text-muted">{n + 1}.</span> <RichText text={q.prompt} />
                  </p>
                  {q.promptTr && (
                    <p dir="auto" className="mt-1 whitespace-pre-line text-sm leading-relaxed text-muted">
                      <RichText text={q.promptTr} />
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-xs text-muted">
                  {q.marks} mark{q.marks > 1 ? 's' : ''}
                </span>
              </div>
              {q.kind === 'multi' && <p className="mt-1 text-xs text-muted">Pick every right option.</p>}
              <ul className="mt-3 space-y-2">
                {q.options.map((o, i) => {
                  const on = mine.includes(i);
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => pick(q, i)}
                        dir={q.style.dir}
                        className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-start text-sm transition ${
                          on ? 'border-brand bg-brand-soft font-semibold' : 'border-line hover:border-brand/50'
                        }`}
                      >
                        <span
                          className={`grid h-5 w-5 shrink-0 place-items-center border ${q.kind === 'multi' ? 'rounded' : 'rounded-full'} ${
                            on ? 'border-brand bg-brand text-white' : 'border-line'
                          }`}
                        >
                          {on && <Check size={12} />}
                        </span>
                        <span className="min-w-0">
                          <span dir="auto" className="block">
                            <RichText text={o} />
                          </span>
                          {q.optionsTr?.[i] && (
                            <span dir="auto" className="block text-[0.95em] font-normal text-muted">
                              <RichText text={q.optionsTr[i]} />
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 h-4 text-right text-[11px] text-muted">
                {status[q.id] === 'saving' ? 'Saving…' : status[q.id] === 'saved' ? 'Saved' : status[q.id] === 'error' ? 'Not saved' : ''}
              </p>
            </li>
          );
        })}
      </ol>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <span className="text-sm text-muted">{questions.length - answered} unanswered</span>
          <button
            type="button"
            className="btn-primary"
            disabled={submitting}
            onClick={() => {
              const blank = questions.length - answered;
              if (blank > 0 && !confirm(`${blank} question(s) are unanswered. Submit anyway?`)) return;
              finish();
            }}
          >
            {submitting ? 'Submitting…' : 'Submit exam'}
          </button>
        </div>
      </div>
    </div>
  );
}

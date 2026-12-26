'use client';
import { RichText, SIZE_CLASS, type QuestionStyle } from '@/components/RichText';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Clock } from 'lucide-react';
import { saveAnswer, startAttempt, submitAttempt } from '@/app/actions/exams';

/** Read outside render, so the lint rule about clocks in render does not apply. */
const nowMs = () => Date.now();

type Q = { id: number; kind: 'single' | 'multi' | 'truefalse' | 'short' | 'long'; prompt: string; options: string[]; marks: number; promptTr: string | null; optionsTr: string[] | null; style: QuestionStyle };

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
  attemptId: number; deadline: number; serverNow: number; questions: Q[]; saved: Record<string, number[] | string>;
}) {
  const router = useRouter();
  const offset = useRef(0);
  const [answers, setAnswers] = useState<Record<string, number[] | string>>(saved);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const typed = useRef<Record<number, string>>({}); // last text typed in each written answer
  const [left, setLeft] = useState(() => Math.max(0, deadline - serverNow));
  const [status, setStatus] = useState<Record<number, 'saving' | 'saved' | 'error'>>({});
  const [msg, setMsg] = useState('');
  // The phone app shows one question at a time (CSS hides the others); the website shows them all.
  const [at, setAt] = useState(0);
  const [submitting, start] = useTransition();
  const finished = useRef(false);

  /** Saves one answer on the server; the server keeps only what arrives before the deadline. */
  const send = (qid: number, value: number[] | string) => {
    setStatus((s) => ({ ...s, [qid]: 'saving' }));
    return saveAnswer(attemptId, qid, value).then((r) => {
      setStatus((s) => ({ ...s, [qid]: r.ok ? 'saved' : 'error' }));
      if (!r.ok) {
        setMsg(r.error);
        if (/Time is up|closed/.test(r.error)) {
          finished.current = true;
          router.refresh();
        }
      }
    });
  };

  /** Written answers: saved 1.5 s after typing stops, and at once when leaving the box or submitting. */
  const flushText = async () => {
    const ids = Object.keys(timers.current).map(Number);
    for (const id of ids) {
      clearTimeout(timers.current[id]);
      delete timers.current[id];
      const v = typed.current[id];
      if (typeof v === 'string') await send(id, v);
    }
  };
  const type = (q: Q, text: string) => {
    if (finished.current) return;
    typed.current[q.id] = text;
    setAnswers((a) => ({ ...a, [q.id]: text }));
    setStatus((s) => ({ ...s, [q.id]: 'saving' }));
    clearTimeout(timers.current[q.id]);
    timers.current[q.id] = setTimeout(() => {
      delete timers.current[q.id];
      send(q.id, text);
    }, 1500);
  };

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    start(async () => {
      await flushText();
      await submitAttempt(attemptId);
      router.refresh();
    });
  };

  useEffect(() => {
    offset.current = serverNow - nowMs();
    const t = setInterval(() => {
      const ms = Math.max(0, deadline - (nowMs() + offset.current));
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
    const v = answers[q.id];
    const cur = Array.isArray(v) ? v : [];
    const next = q.kind === 'multi' ? (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]) : [i];
    setAnswers((a) => ({ ...a, [q.id]: next }));
    send(q.id, next);
  };

  const has = (q: Q) => {
    const v = answers[q.id];
    return typeof v === 'string' ? v.trim().length > 0 : (v ?? []).length > 0;
  };
  const answered = questions.filter(has).length;
  const go = (n: number) => {
    setAt(n);
    window.scrollTo(0, 0);
  };
  const ask = () => {
    const blank = questions.length - answered;
    if (blank > 0 && !confirm(`${blank} question(s) are unanswered. Submit anyway?`)) return;
    finish();
  };
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);
  const low = left < 60_000;

  return (
    <div className="pb-24">
      <div className="exam-bar sticky top-16 z-10 -mx-4 mb-4 flex items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <span className="text-sm text-muted">
          {answered}/{questions.length} answered
        </span>
        <span className={`flex items-center gap-1.5 font-mono text-lg font-bold tabular-nums ${low ? 'text-red-600' : ''}`}>
          <Clock size={18} /> {String(mm).padStart(2, '0')}:{String(ss).padStart(2, '0')}
        </span>
      </div>
      {msg && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>}

      <div className="app-only mb-3">
        <p className="text-[13px] text-muted">Question {at + 1} of {questions.length}</p>
        <span className="ap-bar"><i style={{ width: `${((at + 1) / questions.length) * 100}%`, transition: 'width 0.3s' }} /></span>
      </div>
      <ol className="exam-list space-y-4">
        {questions.map((q, n) => {
          const raw = answers[q.id];
          const mine = Array.isArray(raw) ? raw : [];
          const text = typeof raw === 'string' ? raw : '';
          const isText = q.kind === 'short' || q.kind === 'long';
          return (
            <li key={q.id} data-now={n === at || undefined} className="card p-5">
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
              {isText && (
                <>
                  <textarea
                    dir="auto"
                    aria-label={`Answer to question ${n + 1}`}
                    className={`input mt-3 ${q.kind === 'long' ? 'min-h-48' : 'min-h-20'}`}
                    maxLength={q.kind === 'long' ? 8000 : 1000}
                    placeholder="Write your answer here (Urdu or English)"
                    value={text}
                    onChange={(e) => type(q, e.target.value)}
                    onBlur={() => { if (timers.current[q.id]) flushText(); }}
                  />
                  <p className="mt-1 text-[11px] text-muted">{text.length} / {q.kind === 'long' ? 8000 : 1000} · a teacher marks this answer after you submit</p>
                </>
              )}
              <ul className={isText ? 'hidden' : 'mt-3 space-y-2'}>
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

      <div className="site-only fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <span className="text-sm text-muted">{questions.length - answered} unanswered</span>
          <button
            type="button"
            className="btn-primary"
            disabled={submitting}
            onClick={ask}
          >
            {submitting ? 'Submitting…' : 'Submit exam'}
          </button>
        </div>
      </div>

      <div className="app-only fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {at === questions.length - 1 && answered < questions.length && (
          <button type="button" className="ap-ink mb-1 min-h-11 w-full text-center text-[13px] font-semibold" onClick={() => go(questions.findIndex((q) => !has(q)))}>
            {questions.length - answered} not answered · go to the first one
          </button>
        )}
        <div className="flex gap-2.5">
          <button type="button" className="btn-ghost min-h-12 flex-1 justify-center border border-line" disabled={at === 0 || submitting} onClick={() => go(at - 1)}>Back</button>
          {at < questions.length - 1 ? (
            <button type="button" className="btn-primary min-h-12 flex-[2] justify-center" onClick={() => go(at + 1)}>Next question</button>
          ) : (
            <button type="button" className="btn-primary min-h-12 flex-[2] justify-center" disabled={submitting} onClick={ask}>{submitting ? 'Submitting…' : 'Submit exam'}</button>
          )}
        </div>
      </div>
    </div>
  );
}

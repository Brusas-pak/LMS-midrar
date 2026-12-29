'use client';

import { removeRow } from '@/lib/removeRow';
import { useState, useTransition } from 'react';
import { Archive, Bold, Check, CircleCheck, Languages, Lock, Pencil, Plus, Upload, X } from 'lucide-react';
import { DEFAULT_STYLE, RichText, SIZE_CLASS, type QuestionStyle } from '@/components/RichText';
import { archiveQuestion, importQuestions, saveQuestion, translateDraft, translateMissing, updateExam, type ExamSettings, type QuestionInput } from '@/app/actions/exams';
import type { ActionResult } from '@/app/actions/courses';
import { IconBtn } from '@/components/tree';

type Q = QuestionInput & { id: number };
type Result = {
  name: string; email: string; attempt: number; started: string; submitted: string | null;
  score: number | null; total: number | null; auto: boolean; passed: boolean | null;
};

const TYPE_LABEL = { single: 'One right answer', multi: 'Several right answers', truefalse: 'True / False', short: 'Short answer', long: 'Long answer' } as const;
const written = (k: string) => k === 'short' || k === 'long';

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const run = (fn: () => Promise<ActionResult>, ok?: () => void, msg = '') =>
    start(async () => {
      setError('');
      setDone('');
      const r = await fn();
      if (r.ok) {
        setDone(msg);
        ok?.();
      } else setError(r.error);
    });
  return { pending, error, done, run };
}

export function ExamEditor({
  examId, canEdit, locked, settings, questions, results, translateReady,
}: {
  examId: number; canEdit: boolean; locked: boolean; settings: ExamSettings; questions: Q[]; results: Result[]; translateReady: boolean;
}) {
  const untranslated = questions.filter((q) => !q.promptTr).length;
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);
  const { pending, error, run } = useRun();

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-5">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-bold tracking-tight">
              Questions <span className="font-normal text-muted">· {questions.length} · {totalMarks} marks</span>
            </h2>
            {canEdit && !locked && editing === null && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="btn-ghost cursor-pointer py-1.5" title="CSV with columns: question, A, B, C, D, correct (optional: marks)">
                  <Upload size={15} /> Import CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const text = await f.text();
                      run(() => importQuestions(examId, text));
                    }}
                  />
                </label>
                {translateReady && untranslated > 0 && (
                  <button type="button" className="btn-ghost py-1.5" disabled={pending} onClick={() => run(() => translateMissing(examId))}>
                    <Languages size={15} /> Translate {untranslated} missing
                  </button>
                )}
                <button type="button" className="btn-primary py-1.5" onClick={() => setEditing('new')}>
                  <Plus size={15} /> Add question
                </button>
              </div>
            )}
          </div>
          {locked && (
            <p className="flex items-center gap-2 border-b border-line bg-amber-50/60 px-5 py-2.5 text-xs text-amber-800">
              <Lock size={13} /> Students have started this exam, so questions can no longer change. Times can still be changed.
            </p>
          )}
          {error && <p className="px-5 pt-3 text-sm text-red-600">{error}</p>}
          {pending && <p className="px-5 pt-3 text-sm text-muted">Working…</p>}
          {questions.length === 0 && editing !== 'new' && <p className="px-5 py-8 text-center text-sm text-muted">No questions yet.</p>}
          <ol className="divide-y divide-line">
            {questions.map((q, i) =>
              editing === q.id ? (
                <li key={q.id} className="p-5">
                  <QuestionForm examId={examId} initial={q} translateReady={translateReady} onDone={() => setEditing(null)} />
                </li>
              ) : (
                <li key={q.id} className="group px-5 py-4">
                  <div className="flex gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-paper text-xs font-bold">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p dir={q.style?.dir ?? 'auto'} className={`whitespace-pre-line font-medium ${SIZE_CLASS[q.style?.size ?? 'base']}`}>
                        <RichText text={q.prompt} />
                      </p>
                      {q.promptTr && (
                        <p dir="auto" className="mt-0.5 whitespace-pre-line text-sm text-muted">
                          <RichText text={q.promptTr} />
                        </p>
                      )}
                      {written(q.kind) && (
                        <p className="mt-2 rounded-lg bg-paper/60 px-3 py-2 text-xs text-muted" dir="auto">
                          {q.modelAnswer ? <>Model answer (staff only): <span className="whitespace-pre-line text-ink">{q.modelAnswer}</span></> : 'Written answer, marked by staff. No model answer.'}
                        </p>
                      )}
                      <ul className="mt-2 space-y-1">
                        {q.options.map((o, k) => (
                          <li key={k} className={`flex items-center gap-2 text-sm ${q.correct.includes(k) ? 'font-semibold text-emerald-700' : 'text-muted'}`}>
                            {q.correct.includes(k) ? <CircleCheck size={15} /> : <span className="h-[15px] w-[15px] shrink-0 rounded-full border border-line" />}
                            <span dir="auto"><RichText text={o} /></span>
                            {q.optionsTr?.[k] && <span dir="auto" className="font-normal text-muted">· <RichText text={q.optionsTr[k]} /></span>}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-xs text-muted">
                        {TYPE_LABEL[q.kind]} · {q.marks} mark{q.marks > 1 ? 's' : ''}
                        {!q.promptTr && ' · no translation yet'}
                      </p>
                    </div>
                    {canEdit && !locked && (
                      <span className="flex shrink-0 items-center gap-0.5 self-start opacity-60 transition group-hover:opacity-100">
                        <IconBtn label="Edit question" onClick={() => setEditing(q.id)}>
                          <Pencil size={14} />
                        </IconBtn>
                        <IconBtn
                          label="Archive question"
                          disabled={pending}
                          onClick={(e) => { const at = e.currentTarget; run(() => removeRow(at, { title: 'Take this question out?', text: 'It leaves the exam. It is kept in the archive, not deleted.', word: 'Take out' }, () => archiveQuestion(examId, q.id))); }}
                        >
                          <Archive size={14} />
                        </IconBtn>
                      </span>
                    )}
                  </div>
                </li>
              )
            )}
          </ol>
          {editing === 'new' && (
            <div className="border-t border-line p-5">
              <QuestionForm examId={examId} initial={null} translateReady={translateReady} onDone={() => setEditing(null)} />
            </div>
          )}
        </section>

        <section className="card overflow-hidden">
          <h2 className="border-b border-line px-5 py-4 font-bold tracking-tight">
            Results <span className="font-normal text-muted">· {results.length} attempt{results.length === 1 ? '' : 's'}</span>
          </h2>
          {results.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">Nobody has taken this exam yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-paper text-left text-xs text-muted">
                  <tr>
                    <th className="px-5 py-2 font-semibold">Student</th>
                    <th className="px-3 py-2 font-semibold">Try</th>
                    <th className="px-3 py-2 font-semibold">Started</th>
                    <th className="px-3 py-2 font-semibold">Submitted</th>
                    <th className="px-3 py-2 font-semibold">Score</th>
                    <th className="px-5 py-2 font-semibold">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {results.map((r, i) => (
                    <tr key={i}>
                      <td className="px-5 py-2.5">
                        <p className="font-medium">{r.name}</p>
                        <p className="text-xs text-muted">{r.email}</p>
                      </td>
                      <td className="px-3 py-2.5">{r.attempt}</td>
                      <td className="px-3 py-2.5 text-xs">{r.started}</td>
                      <td className="px-3 py-2.5 text-xs">{r.submitted ? `${r.submitted}${r.auto ? ' (time up)' : ''}` : 'In progress'}</td>
                      <td className="px-3 py-2.5">{r.score !== null ? `${r.score}/${r.total}` : '–'}</td>
                      <td className="px-5 py-2.5">
                        {r.passed === null ? (
                          '–'
                        ) : r.passed ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Passed</span>
                        ) : (
                          <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600">Not passed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <Settings examId={examId} initial={settings} canEdit={canEdit} />
    </div>
  );
}

function Settings({ examId, initial, canEdit }: { examId: number; initial: ExamSettings; canEdit: boolean }) {
  const [v, setV] = useState(initial);
  const { pending, error, done, run } = useRun();
  const num = (k: keyof ExamSettings) => (e: { target: { value: string } }) => setV({ ...v, [k]: Number(e.target.value) });
  return (
    <aside className="card h-fit space-y-3 p-5 lg:sticky lg:top-20">
      <h2 className="font-bold tracking-tight">Exam settings</h2>
      <p className="text-xs text-muted">Times are Pakistan time. The server enforces them: the exam cannot be started early, and answers are refused once time is up.</p>
      <label className="block text-xs text-muted">
        Opens
        <input type="datetime-local" className="input py-1.5" disabled={!canEdit} value={v.opens} onChange={(e) => setV({ ...v, opens: e.target.value })} />
      </label>
      <label className="block text-xs text-muted">
        Closes (last moment to start)
        <input type="datetime-local" className="input py-1.5" disabled={!canEdit} value={v.closes} onChange={(e) => setV({ ...v, closes: e.target.value })} />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="block text-xs text-muted">
          Minutes
          <input type="number" min={1} max={600} className="input py-1.5" disabled={!canEdit} value={v.durationMin} onChange={num('durationMin')} />
        </label>
        <label className="block text-xs text-muted">
          Pass %
          <input type="number" min={0} max={100} className="input py-1.5" disabled={!canEdit} value={v.passPercent} onChange={num('passPercent')} />
        </label>
        <label className="block text-xs text-muted">
          Attempts
          <input type="number" min={1} max={10} className="input py-1.5" disabled={!canEdit} value={v.maxAttempts} onChange={num('maxAttempts')} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" disabled={!canEdit} checked={v.shuffle} onChange={(e) => setV({ ...v, shuffle: e.target.checked })} /> Shuffle question order
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" disabled={!canEdit} checked={v.showAnswers} onChange={(e) => setV({ ...v, showAnswers: e.target.checked })} /> Show right answers after the exam closes
      </label>
      <p className="text-xs text-muted">Each student&apos;s time ends at their start + minutes, or at the closing time if that comes first.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {done && <p className="text-sm text-emerald-700">{done}</p>}
      {canEdit && (
        <button type="button" className="btn-primary w-full" disabled={pending} onClick={() => run(() => updateExam(examId, v), undefined, 'Saved.')}>
          {pending ? 'Saving…' : 'Save settings'}
        </button>
      )}
    </aside>
  );
}

function QuestionForm({ examId, initial, onDone, translateReady }: { examId: number; initial: Q | null; onDone: () => void; translateReady: boolean }) {
  const [promptTr, setPromptTr] = useState(initial?.promptTr ?? '');
  const [optionsTr, setOptionsTr] = useState<string[]>(initial?.optionsTr ?? []);
  const [trBusy, startTr] = useTransition();
  const [trMsg, setTrMsg] = useState('');
  const [kind, setKind] = useState<QuestionInput['kind']>(initial?.kind ?? 'single');
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [options, setOptions] = useState<string[]>(initial && initial.kind !== 'truefalse' ? initial.options : ['', '', '', '']);
  const [correct, setCorrect] = useState<number[]>(initial?.correct ?? []);
  const [marks, setMarks] = useState(initial?.marks ?? 1);
  const [style, setStyle] = useState<QuestionStyle>(initial?.style ?? DEFAULT_STYLE);
  const [model, setModel] = useState(initial?.modelAnswer ?? '');
  const { pending, error, run } = useRun();
  const isText = written(kind);
  const shown = kind === 'truefalse' ? ['True', 'False'] : options;

  /** B button: wraps the selected words of the field being typed in with ** (bold). */
  const boldSelection = () => {
    const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    const field = el?.dataset?.field;
    if (!el || !field) return;
    const v = el.value;
    const a = el.selectionStart ?? v.length;
    const b = el.selectionEnd ?? v.length;
    const picked = v.slice(a, b) || 'bold';
    const next = `${v.slice(0, a)}**${picked}**${v.slice(b)}`;
    const i = Number(field.split('-')[1]);
    if (field === 'prompt') setPrompt(next);
    else if (field === 'tr') setPromptTr(next);
    else if (field.startsWith('opt-')) setOptions((o) => o.map((x, k) => (k === i ? next : x)));
    else if (field.startsWith('tropt-')) setOptionsTr((o) => { const n = [...o]; n[i] = next; return n; });
    requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2 + picked.length));
  };
  const keep = (e: { preventDefault: () => void }) => e.preventDefault(); // keep the cursor in the field

  const toggle = (i: number) => {
    if (kind === 'multi') setCorrect((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]));
    else setCorrect([i]);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(TYPE_LABEL) as QuestionInput['kind'][]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setKind(k);
              setCorrect([]);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${kind === k ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line text-muted'}`}
          >
            {TYPE_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-paper/60 p-1.5">
        <button type="button" title="Bold: select words, then press" onMouseDown={keep} onClick={boldSelection} className="rounded-lg px-2 py-1 hover:bg-surface">
          <Bold size={15} />
        </button>
        <span className="mx-1 h-5 w-px bg-line" />
        {(['sm', 'base', 'lg', 'xl'] as const).map((z, i) => (
          <button
            key={z}
            type="button"
            title="Text size for students"
            onMouseDown={keep}
            onClick={() => setStyle({ ...style, size: z })}
            className={`rounded-lg px-2 py-1 text-xs font-semibold ${style.size === z ? 'bg-surface text-brand-dark shadow-sm' : 'text-muted hover:bg-surface'}`}
          >
            {['S', 'M', 'L', 'XL'][i]}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        {(['auto', 'rtl', 'ltr'] as const).map((d) => (
          <button
            key={d}
            type="button"
            title={d === 'auto' ? 'Direction from the text' : d === 'rtl' ? 'Right to left (Urdu / Arabic)' : 'Left to right (English)'}
            onMouseDown={keep}
            onClick={() => setStyle({ ...style, dir: d })}
            className={`rounded-lg px-2 py-1 text-xs font-semibold ${style.dir === d ? 'bg-surface text-brand-dark shadow-sm' : 'text-muted hover:bg-surface'}`}
          >
            {d === 'auto' ? 'Auto' : d.toUpperCase()}
          </button>
        ))}
      </div>
      <textarea data-field="prompt" dir={style.dir} className="input min-h-20" placeholder="Write the question (Urdu or English)" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      {(prompt.includes('**') || style.size !== 'base') && prompt.trim() && (
        <div className="rounded-xl bg-paper/60 px-3 py-2">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-muted">Students will see</p>
          <p dir={style.dir} className={`whitespace-pre-line ${SIZE_CLASS[style.size]}`}>
            <RichText text={prompt} />
          </p>
        </div>
      )}
      {isText ? (
        <label className="block text-xs text-muted">
          Model answer or marking points (optional, only staff see it)
          <textarea dir="auto" className="input mt-1 min-h-20" maxLength={5000} value={model} onChange={(e) => setModel(e.target.value)} />
          <span className="mt-1 block">Students type their answer ({kind === 'short' ? 'up to 1000' : 'up to 8000'} characters). You give the marks on the marking page after they submit.</span>
        </label>
      ) : (
      <>
      <p className="text-xs text-muted">{kind === 'multi' ? 'Tick every right option.' : 'Tick the right option.'}</p>
      <ul className="space-y-2">
        {shown.map((o, i) => (
          <li key={i} className="flex items-center gap-2">
            <button
              type="button"
              title="Right answer"
              onClick={() => toggle(i)}
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border transition ${correct.includes(i) ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-line text-transparent hover:text-muted'}`}
            >
              <Check size={14} />
            </button>
            {kind === 'truefalse' ? (
              <span className="text-sm">{o}</span>
            ) : (
              <>
                <input data-field={`opt-${i}`} dir={style.dir} className="input py-1.5" placeholder={`Option ${i + 1}`} value={o} onChange={(e) => setOptions(options.map((x, k) => (k === i ? e.target.value : x)))} />
                {options.length > 2 && (
                  <IconBtn
                    label="Remove option"
                    onClick={() => {
                      setOptions(options.filter((_, k) => k !== i));
                      setOptionsTr(optionsTr.filter((_, k) => k !== i));
                      setCorrect(correct.filter((c) => c !== i).map((c) => (c > i ? c - 1 : c)));
                    }}
                  >
                    <X size={14} />
                  </IconBtn>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {kind !== 'truefalse' && options.length < 8 && (
        <button type="button" className="text-xs font-semibold text-brand-dark" onClick={() => setOptions([...options, ''])}>
          + Add option
        </button>
      )}
      </>
      )}
      <div className="rounded-xl border border-dashed border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-muted">Translation for students (Urdu ⇄ English)</p>
          <button
            type="button"
            className="btn-ghost py-1 text-xs"
            disabled={trBusy || !prompt.trim()}
            title={translateReady ? 'Translate automatically, then check and edit' : 'Automatic translation is not set up yet'}
            onClick={() =>
              startTr(async () => {
                setTrMsg('');
                const r = await translateDraft(kind, prompt, options);
                if (!r.ok) return setTrMsg(r.error);
                setPromptTr(r.prompt);
                // Line the translated options up with the typed ones (blank ones stay blank).
                setOptionsTr(kind === 'truefalse' ? r.options : options.map((_, i) => r.options[i] ?? ''));
                setTrMsg('Check the translation and edit anything that is off.');
              })
            }
          >
            <Languages size={14} /> {trBusy ? 'Translating…' : promptTr ? 'Translate again' : 'Translate'}
          </button>
        </div>
        <textarea data-field="tr" dir="auto" className="input mt-2 min-h-16" placeholder="Translated question (optional)" value={promptTr} onChange={(e) => setPromptTr(e.target.value)} />
        {kind !== 'truefalse' && !isText && promptTr && (
          <ul className="mt-2 space-y-1.5">
            {options.map((o, i) => (
              <li key={i} className="flex items-center gap-2">
                <span dir="auto" className="w-1/3 truncate text-xs text-muted">{o || `Option ${i + 1}`}</span>
                <input data-field={`tropt-${i}`} dir="auto" className="input py-1" value={optionsTr[i] ?? ''} onChange={(e) => {
                  const next = [...optionsTr];
                  next[i] = e.target.value;
                  setOptionsTr(next);
                }} />
              </li>
            ))}
          </ul>
        )}
        {trMsg && <p className="mt-1.5 text-xs text-muted">{trMsg}</p>}
      </div>
      <label className="flex items-center gap-2 text-xs text-muted">
        Marks
        <input type="number" min={1} max={100} className="input w-20 py-1.5" value={marks} onChange={(e) => setMarks(Number(e.target.value))} />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-primary py-1.5"
          disabled={pending}
          onClick={() => {
            // Blank options are dropped on the server; keep the ticks pointing at the same text.
            if (isText) {
              const tr = promptTr.trim() ? { promptTr } : {};
              return run(() => saveQuestion(examId, initial?.id ?? null, { kind, prompt, options: [], correct: [], marks, style, modelAnswer: model, ...tr }), onDone);
            }
            const kept = kind === 'truefalse' ? shown.map((_, i) => i) : options.map((o, i) => (o.trim() ? i : -1)).filter((i) => i >= 0);
            const opts = kept.map((i) => shown[i]);
            const right = correct.map((c) => kept.indexOf(c)).filter((i) => i >= 0);
            const tr = promptTr.trim() ? { promptTr, optionsTr: kept.map((i) => optionsTr[i] ?? '') } : {};
            run(() => saveQuestion(examId, initial?.id ?? null, { kind, prompt, options: opts, correct: right, marks, style, ...tr }), onDone);
          }}
        >
          {pending ? 'Saving…' : 'Save question'}
        </button>
        <button type="button" className="btn-ghost py-1.5" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Check, Megaphone, Pencil, Trash2, Video, X } from 'lucide-react';
import { applySchedule, hideNotice, previewSchedule, subjectsFor } from '@/app/actions/schedule';
import type { Option, PlanRow } from '@/lib/scheduleCore';
import { noticeFor, type NoticeKind } from '@/lib/noticeText';
import { applyWords } from '@/lib/scheduleWords';

const ACTION: Record<PlanRow['action'], { label: string; icon: typeof Video; cls: string }> = {
  create: { label: 'New class', icon: Video, cls: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  update: { label: 'Change time', icon: Pencil, cls: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-800' },
  cancel: { label: 'Cancel class', icon: Trash2, cls: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-700' },
  notice: { label: 'Notice only', icon: Megaphone, cls: 'bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200' },
};

const input = 'min-w-0 max-w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm dark:bg-slate-900';

const pkToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());

/** The short reminder students will get for this line (same text the server makes). */
function preview(r: PlanRow, subjectLabel: string) {
  const kind: NoticeKind =
    r.action === 'create' ? 'new' : r.action === 'update' ? 'moved' : r.msgKind === 'not_live' ? 'not_live' : r.msgKind === 'cancelled' || r.action === 'cancel' ? 'cancelled' : 'note';
  const when = r.action === 'create' || r.action === 'update' ? r.when : '';
  return noticeFor(kind, subjectLabel || r.topic, when, pkToday());
}

export function ScheduleDesk({ compact, onDone }: { compact?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [batches, setBatches] = useState<Option[]>([]);
  const [subjects, setSubjects] = useState<Record<string, Option[]>>({});
  const [accounts, setAccounts] = useState<Option[]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [words, setWords] = useState('');
  const [wordsMsg, setWordsMsg] = useState('');

  // Plain words, as on WhatsApp: "Sem 2 ki dono classes Zoom 2 se, baqi main Zoom se".
  const applyTyped = () => {
    if (!rows || !words.trim()) return;
    const r = applyWords(words, rows, accounts);
    setRows(r.rows);
    setWordsMsg(r.reply);
    if (r.changed) setWords('');
  };

  const set = (key: string, patch: Partial<PlanRow>) => setRows((rs) => rs?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? rs);

  const read = () =>
    start(async () => {
      setError('');
      setResult({});
      const res = await previewSchedule(text);
      if (!res.ok) {
        setRows(null);
        setError(res.error);
        return;
      }
      setRows(res.rows);
      setBatches(res.batches);
      setSubjects(res.subjects);
      setAccounts(res.accounts);
    });

  // Another batch: the matched class and subject no longer apply.
  const pickBatch = (key: string, batchId: number | null) =>
    start(async () => {
      setRows((rs) =>
        rs?.map((r) =>
          r.key !== key
            ? r
            : { ...r, batchId, subjectId: null, existingId: null, existingLabel: '', action: r.action === 'update' ? 'create' : r.action === 'cancel' ? 'notice' : r.action }
        ) ?? rs
      );
      if (batchId && !subjects[String(batchId)]) {
        const list = await subjectsFor(batchId);
        setSubjects((s) => ({ ...s, [String(batchId)]: list }));
      }
    });

  const confirm = () =>
    start(async () => {
      if (!rows) return;
      const res = await applySchedule(rows.filter((r) => r.on && !result[r.key]?.ok));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult((old) => ({ ...old, ...Object.fromEntries(res.done.map((d) => [d.key, { ok: d.ok, text: d.text }])) }));
      router.refresh();
      if (res.done.every((d) => d.ok)) onDone?.();
    });

  const ticked = rows?.filter((r) => r.on && !result[r.key]?.ok).length ?? 0;

  return (
    <section className={compact ? 'min-w-0' : 'card min-w-0 p-5'}>
      {!rows ? (
        <>
          <label className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
            <CalendarClock size={16} className="text-brand-dark" /> Office message
          </label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={40000}
            rows={compact ? 8 : 14}
            placeholder={'Paste one or more messages: "Class Notification", "Revised Timetable", "Kindly Note…"'}
            className={`${input} w-full font-mono text-xs leading-relaxed`}
          />
          <div className="mt-3 flex items-center gap-3">
            <button type="button" className="btn-primary" disabled={pending || text.trim().length < 10} onClick={read}>
              {pending ? 'Reading…' : 'Read the schedule'}
            </button>
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        </>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">Check each line. Untick what you do not want. Nothing has changed yet.</p>
            <button type="button" className="text-sm font-semibold text-brand-dark hover:underline" onClick={() => setRows(null)} disabled={pending}>
              Back to the message
            </button>
          </div>
          <ul className="space-y-3">
            {rows.map((r) => {
              const A = ACTION[r.action];
              const done = result[r.key];
              const subs = r.batchId ? subjects[String(r.batchId)] ?? [] : [];
              const locked = pending || !!done?.ok;
              return (
                <li key={r.key} className={`rounded-xl border p-3 ${done?.ok ? 'border-emerald-300 opacity-70' : r.on ? 'border-line' : 'border-dashed border-line opacity-60'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="checkbox" checked={r.on} disabled={locked} onChange={(e) => set(r.key, { on: e.target.checked })} aria-label="Do this" />
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${A.cls}`}>
                      <A.icon size={12} /> {A.label}
                    </span>
                    <span className="text-sm font-semibold">{r.heading}</span>
                    <span className="text-sm text-muted">· {r.topic}</span>
                    {r.instructor && <span className="text-xs text-muted">· {r.instructor}</span>}
                  </div>

                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <select className={input} value={r.batchId ?? ''} disabled={locked} onChange={(e) => pickBatch(r.key, e.target.value ? Number(e.target.value) : null)} aria-label="Batch">
                      <option value="">Pick the batch…</option>
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>{b.label}</option>
                      ))}
                    </select>
                    {r.action !== 'notice' || r.subjectId ? (
                      <select className={input} value={r.subjectId ?? ''} disabled={locked || !r.batchId || r.action === 'cancel' || r.action === 'update'} onChange={(e) => set(r.key, { subjectId: e.target.value ? Number(e.target.value) : null, note: e.target.value ? '' : 'Subject not found: pick it.' })} aria-label="Subject">
                        <option value="">Pick the subject…</option>
                        {subs.map((s) => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>
                    ) : (
                      <span />
                    )}
                  </div>

                  {(r.action === 'create' || r.action === 'update') && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                      <input className={input} value={r.title} maxLength={150} disabled={locked} onChange={(e) => set(r.key, { title: e.target.value })} aria-label="Class name" />
                      <input type="datetime-local" className={input} value={r.when} disabled={locked} onChange={(e) => set(r.key, { when: e.target.value })} aria-label="Start (Pakistan time)" />
                      <label className="flex items-center gap-1 text-xs">
                        <input type="number" className={`${input} w-20`} min={15} max={600} value={r.minutes} disabled={locked} onChange={(e) => set(r.key, { minutes: Number(e.target.value) })} aria-label="Minutes" /> min
                      </label>
                    </div>
                  )}
                  {r.action === 'create' && (
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-xs">
                      <select className={input} value={r.account ?? ''} disabled={locked} onChange={(e) => set(r.key, { account: e.target.value ? Number(e.target.value) : null })} aria-label="Zoom account">
                        <option value="">Main Zoom account</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>{a.label}</option>
                        ))}
                      </select>
                      <label className="flex items-center gap-1.5">
                        <input type="checkbox" checked={r.record} disabled={locked || r.autoAdd} onChange={(e) => set(r.key, { record: e.target.checked })} /> Record in Zoom cloud
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input type="checkbox" checked={r.autoAdd} disabled={locked} onChange={(e) => set(r.key, { autoAdd: e.target.checked, record: e.target.checked || r.record })} /> Upload the recording here by itself
                      </label>
                    </div>
                  )}
                  {r.existingLabel && <p className="mt-2 text-xs text-muted">Class now: {r.existingLabel}</p>}
                  <div className="mt-2 rounded-lg bg-sky-50/70 p-2 text-xs dark:bg-sky-950/40">
                    <label className="flex items-center gap-1.5 font-semibold text-sky-900 dark:text-sky-200">
                      <input type="checkbox" checked={r.notify} disabled={locked} onChange={(e) => set(r.key, { notify: e.target.checked })} /> Remind the students
                    </label>
                    {r.notify && (
                      <input
                        className={`${input} mt-1.5 w-full text-xs`}
                        maxLength={600}
                        disabled={locked}
                        value={r.notice}
                        placeholder={preview(r, subs.find((s) => s.id === r.subjectId)?.label ?? '')}
                        onChange={(e) => set(r.key, { notice: e.target.value })}
                        aria-label="Reminder for the students (leave empty for the short text shown)"
                      />
                    )}
                  </div>
                  {r.note && !done && <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">{r.note}</p>}
                  {done && (
                    <p className={`mt-2 flex items-center gap-1 text-xs font-semibold ${done.ok ? 'text-emerald-700' : 'text-red-600'}`}>
                      {done.ok ? <Check size={14} /> : <X size={14} />} {done.text}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-4 rounded-xl border border-dashed border-line p-3">
            <label className="text-xs font-semibold" htmlFor="sched-words">Tell it in your words (optional)</label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="sched-words"
                className={`${input} flex-1`}
                value={words}
                maxLength={500}
                disabled={pending}
                placeholder="e.g. Sem 2 ki dono classes Zoom 2 se, baqi main Zoom se"
                onChange={(e) => setWords(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyTyped(); } }}
              />
              <button type="button" className="btn-ghost shrink-0" disabled={pending || !words.trim()} onClick={applyTyped}>Apply</button>
            </div>
            {wordsMsg && <p className="mt-1.5 whitespace-pre-line text-xs text-muted">{wordsMsg}</p>}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary" disabled={pending || ticked === 0} onClick={confirm}>
              {pending ? 'Working… (Zoom may take a moment)' : `Confirm ${ticked} step${ticked === 1 ? '' : 's'}`}
            </button>
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        </>
      )}
    </section>
  );
}

export function HideNoticeButton({ id }: { id: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="mt-2 text-xs font-semibold text-red-600 hover:underline"
      onClick={() => start(async () => { await hideNotice(id); router.refresh(); })}
    >
      {pending ? 'Hiding…' : 'Hide this notice'}
    </button>
  );
}

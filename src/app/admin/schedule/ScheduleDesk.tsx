'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Check, Clock, Megaphone, Pencil, Trash2, Type, Users, Video, X } from 'lucide-react';
import { applySchedule, editClass, editOpen, editWhatsAppPlan, hideNotice, takeOpenOff, previewSchedule, subjectsFor } from '@/app/actions/schedule';
import { retitle } from '@/lib/agentCommands';
import type { ClassOption, Option, PlanRow } from '@/lib/scheduleCore';
import { noticeFor, type NoticeKind } from '@/lib/noticeText';

const ACTION: Record<PlanRow['action'], { label: string; icon: typeof Video; cls: string }> = {
  create: { label: 'New class', icon: Video, cls: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  update: { label: 'Change time', icon: Pencil, cls: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-800' },
  cancel: { label: 'Cancel class', icon: Trash2, cls: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-700' },
  notice: { label: 'Notice only', icon: Megaphone, cls: 'bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200' },
  open: { label: 'Every student', icon: Users, cls: 'bg-blue-50 text-blue-700' },
  openoff: { label: 'Cancel, tell everyone', icon: Trash2, cls: 'bg-red-50 text-red-700' },
};

const input = 'min-w-0 max-w-full rounded-lg border border-line bg-white px-3 py-2 text-sm dark:bg-paper';

/** "19:30" -> "7:30 PM": the office reads 12-hour time, whatever the phone's own setting. */
function time12(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
/** Every 5 minutes of the day, shown in 12-hour time. */
const TIMES = Array.from({ length: 288 }, (_, i) => `${String(Math.floor(i / 12)).padStart(2, '0')}:${String((i % 12) * 5).padStart(2, '0')}`);
/** When the Zoom link (and Join for students) opens: `lead` minutes before the class time. */
function zoomOpens(when: string, lead: number) {
  const [d, t] = when.split('T');
  if (!d || !t) return '';
  const [h, m] = t.split(':').map(Number);
  const mins = (h * 60 + m - lead + 1440) % 1440;
  return time12(`${Math.floor(mins / 60)}:${mins % 60}`);
}
function dayLabel(d: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
}

type EditPart = 'zoom' | 'time' | 'name';

const pkToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());

/** The short reminder students will get for this line (same text the server makes). */
function preview(r: PlanRow, subjectLabel: string) {
  const kind: NoticeKind =
    r.action === 'create' ? 'new' : r.action === 'update' ? (r.msgKind === 'postponed' ? 'postponed' : 'moved') : r.msgKind === 'not_live' ? 'not_live' : r.msgKind === 'cancelled' || r.action === 'cancel' ? 'cancelled' : 'note';
  const when = r.action === 'notice' ? '' : r.when;
  return noticeFor(kind, subjectLabel || r.topic, when, pkToday());
}

/** A postponed class without a new day opens with its day and time ready to set. */
const needDay = (rows: PlanRow[]) => Object.fromEntries(rows.filter((r) => r.msgKind === 'postponed' && r.action === 'update' && !r.on).map((r) => [r.key, 'time' as EditPart]));

export function ScheduleDesk({ compact, onDone }: { compact?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [batches, setBatches] = useState<Option[]>([]);
  const [subjects, setSubjects] = useState<Record<string, Option[]>>({});
  const [accounts, setAccounts] = useState<Option[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Record<string, { ok: boolean; text: string }>>({});
  // Which part of a line is open for changing: Zoom account, time, or class name.
  const [open, setOpen] = useState<Record<string, EditPart | null>>({});
  const toggle = (key: string, part: EditPart) => setOpen((o) => ({ ...o, [key]: o[key] === part ? null : part }));

  // Set when the rows are a WhatsApp proposal opened for changes (its "at"): confirming then takes it off WhatsApp.
  const [fromWa, setFromWa] = useState<number | null>(null);
  useEffect(() => {
    const onEdit = (e: Event) => {
      const at = Number((e as CustomEvent).detail);
      if (!Number.isSafeInteger(at) || at <= 0) return;
      start(async () => {
        setError('');
        setResult({});
        const res = await editWhatsAppPlan(at);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setFromWa(at);
        setRows(res.rows);
        setBatches(res.batches);
        setSubjects(res.subjects);
        setAccounts(res.accounts);
        setClasses(res.classes);
        setOpen(needDay(res.rows));
        document.getElementById('schedule-desk')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    const onClass = (e: Event) => {
      const open = e.type === 'open-edit';
      const id = Number((e as CustomEvent).detail);
      if (!Number.isSafeInteger(id) || id <= 0) return;
      start(async () => {
        setError('');
        setResult({});
        setFromWa(null);
        const res = await (open ? editOpen(id) : editClass(id));
        if (!res.ok) {
          setRows(null);
          setError(res.error);
        } else {
          setRows(res.rows);
          setBatches(res.batches);
          setSubjects(res.subjects);
          setAccounts(res.accounts);
          setClasses(res.classes);
          setOpen(needDay(res.rows));
          setOpen({ [res.rows[0].key]: 'time' });
        }
        document.getElementById('schedule-desk')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    window.addEventListener('wa-plan-edit', onEdit);
    window.addEventListener('class-time-edit', onClass);
    window.addEventListener('open-edit', onClass);
    return () => {
      window.removeEventListener('wa-plan-edit', onEdit);
      window.removeEventListener('class-time-edit', onClass);
      window.removeEventListener('open-edit', onClass);
    };
  }, []);

  const set = (key: string, patch: Partial<PlanRow>) => setRows((rs) => rs?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? rs);

  const read = () =>
    start(async () => {
      setError('');
      setResult({});
      const res = await previewSchedule(text);
      setFromWa(null);
      if (!res.ok) {
        setRows(null);
        setError(res.error);
        return;
      }
      setRows(res.rows);
      setBatches(res.batches);
      setSubjects(res.subjects);
      setAccounts(res.accounts);
      setClasses(res.classes);
      setOpen(needDay(res.rows));
    });

  // "Which class?" on a cancel or notice line: a class makes it a cancel, none makes it only a reminder.
  const pickClass = (r: PlanRow, id: number | null) => {
    const c = id ? classes.find((x) => x.id === id) : undefined;
    if (!c) set(r.key, { action: 'notice', existingId: null, existingLabel: '', when: '', note: 'Only a reminder for the students: no class is removed.' });
    else
      set(r.key, {
        action: 'cancel', on: true, existingId: c.id, existingLabel: '', subjectId: c.subjectId, topic: c.subject, when: c.when, notice: '',
        msgKind: r.msgKind === 'not_live' ? 'not_live' : 'cancelled',
        note: r.msgKind === 'not_live' ? 'Not live: the Zoom class is removed; the recording comes later.' : 'Cancelled: the Zoom class is removed.',
      });
  };

  /** A notice for one batch, or for every student. */
  const forEveryone = (key: string) => setRows((rs) => rs?.map((r) => (r.key === key ? { ...r, on: true, action: 'open' as const, batchId: null, batchLabel: '', existingId: null, title: 'Notice from Al Midrar', link: '', note: '' } : r)) ?? rs);

  // Another batch: the matched class and subject no longer apply.
  const pickBatch = (key: string, batchId: number | null) =>
    start(async () => {
      setRows((rs) =>
        rs?.map((r) =>
          r.key !== key
            ? r
            : { ...r, batchId, subjectId: null, existingId: null, existingLabel: '', lead: undefined, action: r.action === 'update' ? 'create' : r.action === 'cancel' ? 'notice' : r.action }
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
      const res = await applySchedule(rows.filter((r) => r.on && !result[r.key]?.ok), fromWa ?? undefined);
      setFromWa(null);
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
    <section id="schedule-desk" className={compact ? 'min-w-0 scroll-mt-4' : 'card min-w-0 scroll-mt-24 p-4 sm:p-5'}>
      {!rows ? (
        <>
          <label htmlFor="office-message" className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <CalendarClock size={16} className="text-brand-dark" /> Office message
          </label>
          <div className={compact ? '' : 'grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end'}>
          <textarea
            id="office-message"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={40000}
            rows={compact ? 8 : 4}
            placeholder={'Paste the WhatsApp message as it is.\n\nOr write what to change: Hadith class cancel'}
            className={`${input} w-full leading-relaxed ${compact ? '' : 'max-h-96 min-h-28 resize-y rounded-xl! [field-sizing:content]'}`}
          />
          <div className={compact ? 'mt-3 flex items-center gap-3' : ''}>
            <button type="button" className={`btn-primary ${compact ? '' : 'min-h-11 w-full lg:w-auto'}`} disabled={pending || text.trim().length < 10} onClick={read}>
              {pending ? 'Reading…' : 'Read the schedule'}
            </button>
            {error && compact && <p role="alert" className="text-sm text-red-600">{error}</p>}
          </div>
          </div>
          {error && !compact && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        </>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">
              {fromWa ? 'The WhatsApp message: change what you need, then confirm. ' : ''}Check each line. Untick what you do not want. Nothing has changed yet.
            </p>
            <button
              type="button"
              className="text-sm font-semibold text-brand-dark hover:underline"
              onClick={() => {
                setRows(null);
                setFromWa(null);
              }}
              disabled={pending}
            >
              {fromWa ? 'Close' : 'Back to the message'}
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
                    <span className="text-sm font-semibold">{A === ACTION.open || A === ACTION.openoff ? r.topic : r.heading}</span>
                    {A !== ACTION.open && A !== ACTION.openoff && <span className="text-sm text-muted">· {r.topic}</span>}
                    {r.instructor && <span className="text-xs text-muted">· {r.instructor}</span>}
                  </div>

                  {r.action === 'open' || r.action === 'openoff' ? <OpenLine r={r} locked={locked} set={(p) => set(r.key, p)} /> : <>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <select className={input} value={r.batchId ?? ''} disabled={locked} onChange={(e) => (e.target.value === 'all' ? forEveryone(r.key) : pickBatch(r.key, e.target.value ? Number(e.target.value) : null))} aria-label="Batch">
                      <option value="">Pick the batch…</option>
                      {r.action === 'notice' && <option value="all">Every student</option>}
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>{b.label}</option>
                      ))}
                    </select>
                    {r.action === 'notice' || r.action === 'cancel' ? (
                      <select className={input} value={r.existingId ?? ''} disabled={locked || !r.batchId} onChange={(e) => pickClass(r, e.target.value ? Number(e.target.value) : null)} aria-label="Which class is off?">
                        <option value="">Which class? (none: only a reminder)</option>
                        {classes.filter((c) => c.batchId === r.batchId).map((c) => (
                          <option key={c.id} value={c.id}>{c.label}</option>
                        ))}
                      </select>
                    ) : (
                      <select className={input} value={r.subjectId ?? ''} disabled={locked || !r.batchId || r.action === 'update'} onChange={(e) => set(r.key, { subjectId: e.target.value ? Number(e.target.value) : null, note: e.target.value ? '' : 'Subject not found: pick it.' })} aria-label="Subject">
                        <option value="">Pick the subject…</option>
                        {subs.map((s) => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  {(r.action === 'create' || r.action === 'update') && (() => {
                    const [d = '', t = ''] = r.when.split('T');
                    const part = open[r.key] ?? null;
                    const accLabel = r.account ? accounts.find((a) => a.id === r.account)?.label ?? 'Zoom account' : 'Main Zoom account';
                    const chip = (p: EditPart, icon: typeof Video, label: string) => {
                      const I = icon;
                      return (
                        <button type="button" disabled={locked} onClick={() => toggle(r.key, p)} aria-expanded={part === p}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${part === p ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line hover:border-brand'}`}>
                          <I size={12} /> {label}
                        </button>
                      );
                    };
                    return (
                      <div className="mt-2 space-y-2">
                        <div className="rounded-lg bg-paper p-2 text-sm">
                          <p className="font-semibold">{r.title || 'Class'}</p>
                          <p className="text-xs text-muted">
                            {dayLabel(d)} · {time12(t)}{r.action === 'create' ? ` · ${accLabel}` : ''}
                          </p>
                          {t && (
                            <p className="mt-0.5 text-xs text-muted">
                              {r.lead
                                ? `Zoom link and Join open at ${zoomOpens(r.when, r.lead)} (${r.lead} minutes before${r.lead === 30 ? ", as the batch's first class" : ''}).`
                                : "Zoom link and Join open 15 minutes before (30 for a batch's first class)."}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {r.action === 'create' && chip('zoom', Video, 'Change Zoom account')}
                          {chip('time', Clock, 'Change time')}
                          {chip('name', Type, 'Change class name')}
                        </div>
                        {part === 'zoom' && r.action === 'create' && (
                          <div className="unfold flex flex-wrap items-center gap-4 text-xs">
                            {accounts.length ? (
                              <select className={input} value={r.account ?? ''} disabled={locked} onChange={(e) => set(r.key, { account: e.target.value ? Number(e.target.value) : null })} aria-label="Zoom account">
                                <option value="">Main Zoom account</option>
                                {accounts.map((a) => (
                                  <option key={a.id} value={a.id}>{a.label}</option>
                                ))}
                              </select>
                            ) : (
                              <p className="font-medium text-amber-700 dark:text-amber-300">Only the main Zoom account is added. A second account can be added by the super admin on the Zoom page.</p>
                            )}
                            <label className="flex items-center gap-1.5">
                              <input type="checkbox" checked={r.record} disabled={locked || r.autoAdd} onChange={(e) => set(r.key, { record: e.target.checked })} /> Record in Zoom cloud
                            </label>
                            <label className="flex items-center gap-1.5">
                              <input type="checkbox" checked={r.autoAdd} disabled={locked} onChange={(e) => set(r.key, { autoAdd: e.target.checked, record: e.target.checked || r.record })} /> Upload the recording here by itself
                            </label>
                          </div>
                        )}
                        {part === 'time' && (
                          <div className="unfold flex flex-wrap items-center gap-2 text-xs">
                            <input type="date" className={input} value={d} disabled={locked} onChange={(e) => set(r.key, { when: `${e.target.value}T${t || '19:00'}`, title: e.target.value ? retitle(r.title, e.target.value) : r.title, ...(r.msgKind === 'postponed' ? { on: true } : {}) })} aria-label="Class date" />
                            <select className={input} value={t} disabled={locked} onChange={(e) => set(r.key, { when: `${d}T${e.target.value}`, ...(r.msgKind === 'postponed' ? { on: true } : {}) })} aria-label="Class time (Pakistan)">
                              {!TIMES.includes(t) && t && <option value={t}>{time12(t)}</option>}
                              {TIMES.map((x) => (
                                <option key={x} value={x}>{time12(x)}</option>
                              ))}
                            </select>
                            <label className="flex items-center gap-1">
                              <input type="number" className={`${input} w-20`} min={15} max={600} value={r.minutes} disabled={locked} onChange={(e) => set(r.key, { minutes: Number(e.target.value) })} aria-label="Minutes" /> min
                            </label>
                            <span className="text-muted">Class time, Pakistan. The Zoom link opens before it by itself.</span>
                          </div>
                        )}
                        {part === 'name' && (
                          <input className={`${input} w-full`} value={r.title} maxLength={150} disabled={locked} onChange={(e) => set(r.key, { title: e.target.value })} aria-label="Class name" />
                        )}
                      </div>
                    );
                  })()}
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
                  </>}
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

/** One line for every student: an orientation on its own Zoom link, or a notice. */
function OpenLine({ r, locked, set }: { r: PlanRow; locked: boolean; set: (p: Partial<PlanRow>) => void }) {
  const [d = '', t = ''] = r.when.split('T');
  if (r.action === 'openoff') return <p className="mt-2 text-sm text-muted">{r.existingLabel}. Every student gets a notification that it is cancelled.</p>;
  return (
    <div className="mt-2 space-y-2">
      <input className={`${input} w-full`} value={r.title} maxLength={120} disabled={locked} onChange={(e) => set({ title: e.target.value })} aria-label="Name the students see" />
      {r.link ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" className={input} value={d} disabled={locked} onChange={(e) => set({ when: e.target.value ? `${e.target.value}T${t || '18:00'}` : '', on: true, note: '' })} aria-label="Date" />
            <select className={input} value={t} disabled={locked || !d} onChange={(e) => set({ when: `${d}T${e.target.value}`, on: true, note: '' })} aria-label="Time (Pakistan)">
              {!TIMES.includes(t) && <option value={t}>{t ? time12(t) : 'Time'}</option>}
              {TIMES.map((x) => <option key={x} value={x}>{time12(x)}</option>)}
            </select>
          </div>
          <p className="text-xs text-muted">Every student gets a reminder and a notification, with a button that opens the meeting in the Zoom app. It is not a class: no attendance and no recording here.</p>
        </>
      ) : (
        <textarea className={`${input} w-full`} rows={3} value={r.notice} maxLength={600} disabled={locked} onChange={(e) => set({ notice: e.target.value })} aria-label="Notice for every student" />
      )}
    </div>
  );
}

/** Beside an orientation the students see now: change its time, or take it off after a second press. */
export function OpenButtons({ id, meeting, name }: { id: number; meeting: boolean; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sure, setSure] = useState(false);
  const cls = 'tap inline-flex h-11 items-center rounded-full px-3 text-xs font-semibold xl:h-9';
  return (
    <span className="-mr-2 flex shrink-0 items-center">
      {meeting && !sure && <button type="button" className={`${cls} text-muted hover:text-ink`} aria-label={`Change the time of ${name}`} onClick={() => window.dispatchEvent(new CustomEvent('open-edit', { detail: id }))}>Change time</button>}
      {sure && <button type="button" className={`${cls} text-muted`} disabled={pending} onClick={() => setSure(false)}>Keep it</button>}
      <button type="button" disabled={pending} className={`${cls} ${sure ? 'text-red-600' : 'text-muted hover:text-red-600'}`} aria-label={`${meeting ? 'Cancel' : 'Hide'} ${name}`}
        onClick={() => (meeting && !sure ? setSure(true) : start(async () => { await takeOpenOff(id); router.refresh(); }))}>
        {pending ? 'Working…' : sure ? 'Yes, cancel and tell everyone' : meeting ? 'Cancel' : 'Hide'}
      </button>
    </span>
  );
}

/** Beside a class of today: opens it in the desk with the time ready to change. */
export function ChangeTimeButton({ id, name }: { id: number; name: string }) {
  return (
    <button
      type="button"
      aria-label={`Change the time of ${name}`}
      onClick={() => window.dispatchEvent(new CustomEvent('class-time-edit', { detail: id }))}
      className="tap inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-line px-3 text-xs font-semibold sm:h-9 sm:px-3.5 hover:border-brand"
    >
      Change time
    </button>
  );
}

export function HideNoticeButton({ id }: { id: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label="Hide from students"
      title="Hide from students"
      className="tap -my-2 -mr-2 inline-flex h-11 shrink-0 items-center rounded-full px-3 text-xs font-semibold text-muted hover:text-red-600 xl:h-9"
      onClick={() => start(async () => { await hideNotice(id); router.refresh(); })}
    >
      {pending ? 'Hiding…' : 'Hide'}
    </button>
  );
}

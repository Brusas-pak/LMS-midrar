'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarDays, Check, ChevronDown, FileUp, Pencil } from 'lucide-react';
import { applySchedule, subjectsFor } from '@/app/actions/schedule';
import { timetableDay, titleFor, type Pickers } from '@/app/actions/timetable';
import { retitle } from '@/lib/agentCommands';
import type { PlanRow } from '@/lib/scheduleCore';
import type { DayPlan } from '@/lib/timetable';
import { field, time12, TIMES } from './time';

const dayText = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(new Date(`${d}T00:00:00Z`));
const plural = (n: number) => `${n} ${n === 1 ? 'class' : 'classes'}`;
const isTa = (r: PlanRow) => /T\.A\./.test(r.title);

/**
 * The classes of a day as the timetable has them, ready to be made. One line each; the pencil opens everything that can
 * be changed. Nothing is made before the button is pressed.
 */
export function TimetableDay({ plans, pick, asked }: { plans: DayPlan[]; pick: Pickers | null; asked: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [days, setDays] = useState<Record<string, DayPlan>>(() => Object.fromEntries(plans.map((p) => [p.date, p])));
  // Tomorrow, unless classes of today are still to be made.
  const [date, setDate] = useState(() => (plans[0]?.rows.some((r) => r.on) ? plans[0].date : plans[1]?.date ?? ''));
  const [subjects, setSubjects] = useState(pick?.subjects ?? {});
  const [waAsked, setWaAsked] = useState(asked);
  const [open, setOpen] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [wide, setWide] = useState(false);
  // New from the server (a class made or cancelled elsewhere): take it, and keep what was changed here.
  const sig = JSON.stringify(plans.map((p) => [p.date, p.made, p.rows.map((r) => r.key)]));
  const [seen, setSeen] = useState(sig);
  if (sig !== seen) {
    setSeen(sig);
    setDays((d) => ({ ...d, ...Object.fromEntries(plans.map((p) => [p.date, { ...p, rows: p.rows.map((r) => d[p.date]?.rows.find((o) => o.key === r.key) ?? r) }])) }));
  }

  if (!plans.length || !pick)
    return (
      <section className="card flex flex-wrap items-center gap-3 p-4 sm:p-5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-dark"><CalendarDays size={20} /></span>
        <div className="min-w-0 flex-1 basis-52">
          <p className="text-sm font-semibold">Let the timetable fill each day</p>
          <p className="text-xs text-muted">Add the weekly timetable once (Word or PDF). Each day&apos;s classes are then suggested here, and you only confirm.</p>
        </div>
        <Link href="/admin/schedule/timetable" className="btn-primary min-h-11 w-full justify-center sm:w-auto"><FileUp size={16} /> Add the timetable</Link>
      </section>
    );

  const plan = days[date];
  const rows = plan?.rows ?? [];
  const on = rows.filter((r) => r.on);
  const set = (key: string, patch: Partial<PlanRow>) =>
    setDays((d) => ({ ...d, [date]: { ...d[date], rows: d[date].rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) } }));

  const show = (d: string) => {
    if (!d) return;
    setMsg(null);
    setOpen(null);
    setFailed({});
    if (days[d]) return setDate(d);
    start(async () => {
      const res = await timetableDay(d);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setDays((x) => ({ ...x, [d]: res.plan }));
      setSubjects((s) => ({ ...s, ...res.pick.subjects }));
      if (res.asked) setWaAsked(d);
      setDate(d);
    });
  };

  const toBatch = (r: PlanRow, id: number | null) =>
    start(async () => {
      const label = pick.batches.find((b) => b.id === id)?.label.split(' · ').slice(1).join(' · ') ?? '';
      set(r.key, { batchId: id, batchLabel: label, subjectId: null, on: false, lead: undefined, note: id ? 'Pick the subject.' : 'Pick the batch.' });
      if (!id) return;
      const list = subjects[String(id)] ?? (await subjectsFor(id));
      setSubjects((s) => ({ ...s, [String(id)]: list }));
      // The same subject there, when it has one of that name.
      const same = list.find((s) => s.label.toLowerCase() === r.topic.toLowerCase()) ?? (list.length === 1 ? list[0] : undefined);
      if (same) await toSubject({ ...r, batchId: id }, same.id, same.label);
    });
  const toSubject = async (r: PlanRow, id: number | null, label: string) => {
    if (!id) return set(r.key, { subjectId: null, on: false, note: 'Pick the subject.' });
    set(r.key, { subjectId: id, topic: label, on: true, note: '' });
    const title = await titleFor(id, r.when.slice(0, 10), isTa(r), label);
    if (title) set(r.key, { title });
  };

  const confirm = () =>
    start(async () => {
      setMsg(null);
      // The ones left out go along, so they are not suggested again for this day.
      const res = await applySchedule(rows);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      const ok = new Set(res.done.filter((d) => d.ok).map((d) => d.key));
      setFailed(Object.fromEntries(res.done.filter((d) => !d.ok).map((d) => [d.key, d.text])));
      setDays((x) => ({
        ...x,
        [date]: { ...x[date], rows: x[date].rows.filter((r) => !ok.has(r.key)), made: [...x[date].made, ...on.filter((r) => ok.has(r.key)).map((r) => ({ subject: r.topic, batch: r.batchLabel, when: r.when }))] },
      }));
      setOpen(null);
      if (waAsked === date) setWaAsked(null);
      const bad = res.done.length - ok.size;
      setMsg({ ok: !bad, text: `${plural(ok.size)} made${bad ? `, ${bad} not: see the reason in red` : ''}.` });
      router.refresh();
    });

  const slots = new Map<string, PlanRow[]>();
  for (const r of [...rows].sort((a, b) => a.when.localeCompare(b.when))) slots.set(r.when, [...(slots.get(r.when) ?? []), r]);
  const tab = (d: string, label: string) => {
    const left = days[d]?.rows.filter((r) => r.on).length ?? 0;
    return (
      <button key={d} type="button" aria-pressed={date === d} disabled={pending} onClick={() => show(d)}
        className={`tap min-h-11 flex-1 whitespace-nowrap rounded-xl px-2 sm:px-3 text-[13px] font-semibold sm:min-h-9 sm:flex-none ${date === d ? 'bg-brand text-[#1d1b19]' : 'text-muted hover:text-ink'}`}>
        {label}{left > 0 && <span className="ml-1.5 text-xs font-medium">{left}</span>}
      </button>
    );
  };

  return (
    <section className="card min-w-0" aria-label="Classes from the timetable" aria-busy={pending}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-[15px] font-bold tracking-tight">{date && dayText(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          <p className="text-xs text-muted">
            From the timetable{waAsked === date ? ' · also asked on WhatsApp' : ''} · <Link href="/admin/schedule/timetable" className="font-semibold text-brand-dark hover:underline">Open timetable</Link>
          </p>
        </div>
        <div className="flex w-full gap-1 rounded-2xl border border-line bg-surface p-1 sm:w-auto">
          {plans.map((p, i) => tab(p.date, i === 0 ? 'Today' : 'Tomorrow'))}
          <label className={`tap relative flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-[13px] font-semibold focus-within:ring-2 focus-within:ring-brand sm:min-h-9 sm:flex-none ${plans.some((p) => p.date === date) ? 'text-muted hover:text-ink' : 'bg-brand text-[#1d1b19]'}`}>
            <CalendarDays size={14} /> {plans.some((p) => p.date === date) ? 'Other day' : dayText(date, { day: 'numeric', month: 'short' })}
            <input type="date" value={date} min={plans[0].date} disabled={pending} onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => show(e.target.value)} aria-label="Another day" className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
        </div>
      </header>

      {rows.length === 0 ? (
        <p className="flex items-center justify-center gap-2 px-5 py-8 text-center text-sm text-muted">
          {plan?.made.length ? <><Check size={16} className="text-emerald-700" /> All {plural(plan.made.length)} of this day {plan.made.length === 1 ? 'is' : 'are'} made.</> : 'The timetable has no class on this day.'}
        </p>
      ) : (
        <>
          <ol className="divide-y divide-line">
            {[...slots].map(([when, list]) => (
              <li key={when} className="grid gap-x-2 px-4 py-2 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:px-5">
                <p className="pt-2 text-[15px] font-bold tabular-nums sm:pt-3.5">
                  {time12(when.slice(11))}
                  {when.slice(0, 10) !== date && <span className="ml-2 text-xs font-medium text-muted sm:ml-0 sm:block">{dayText(when.slice(0, 10), { weekday: 'short', day: 'numeric', month: 'short' })}</span>}
                </p>
                <ul className="min-w-0">
                  {list.map((r) => {
                    const edit = open === r.key;
                    const ready = r.batchId !== null && r.subjectId !== null;
                    return (
                      <li key={r.key} className="min-w-0">
                        <div className="flex min-h-12 items-center gap-1">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1.5">
                            <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--color-brand)]" checked={r.on} disabled={pending || !ready} onChange={(e) => set(r.key, { on: e.target.checked })} aria-label={`Make ${r.topic}, ${r.batchLabel}`} />
                            <span className={`min-w-0 flex-1 ${r.on ? '' : 'opacity-60'}`}>
                              <span className="block text-sm font-semibold"><bdi>{r.topic || 'Class'}</bdi>{isTa(r) && <span className="ml-2 rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-muted">T.A.</span>}</span>
                              <span className="block text-xs text-muted">{r.batchLabel || r.heading}{r.instructor && <> · <bdi>{r.instructor}</bdi></>}</span>
                            </span>
                          </label>
                          <button type="button" disabled={pending} aria-expanded={edit} aria-label={`Change ${r.topic}`} onClick={() => setOpen(edit ? null : r.key)}
                            className="tap inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted hover:text-ink">
                            {edit ? <ChevronDown size={16} className="rotate-180" /> : <Pencil size={14} />}<span className="hidden sm:inline">{edit ? 'Close' : 'Change'}</span>
                          </button>
                        </div>
                        {failed[r.key] ? <p role="alert" className="pb-2 pl-8 text-xs font-semibold text-red-600">{failed[r.key]}</p> : r.note && <p className="pb-2 pl-8 text-xs font-medium text-amber-700 dark:text-amber-300">{r.note}</p>}
                        {edit && (
                          <div className="unfold mb-3 grid gap-3 rounded-2xl bg-paper p-3.5 sm:grid-cols-2 sm:p-4">
                            <Labeled text="Batch">
                              <select className={field} value={r.batchId ?? ''} disabled={pending} onChange={(e) => toBatch(r, e.target.value ? Number(e.target.value) : null)}>
                                <option value="">Pick the batch…</option>
                                {pick.batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                              </select>
                            </Labeled>
                            <Labeled text="Subject">
                              <select className={field} value={r.subjectId ?? ''} disabled={pending || !r.batchId} onChange={(e) => start(() => toSubject(r, e.target.value ? Number(e.target.value) : null, e.target.selectedOptions[0]?.text ?? ''))}>
                                <option value="">Pick the subject…</option>
                                {(subjects[String(r.batchId)] ?? []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                              </select>
                            </Labeled>
                            <Labeled text="Day">
                              <input type="date" className={field} value={r.when.slice(0, 10)} disabled={pending} onChange={(e) => e.target.value && set(r.key, { when: `${e.target.value}T${r.when.slice(11)}`, title: retitle(r.title, e.target.value), note: '', on: ready })} />
                            </Labeled>
                            <Labeled text="Class time (Pakistan)">
                              <select className={field} value={r.when.slice(11)} disabled={pending} onChange={(e) => set(r.key, { when: `${r.when.slice(0, 11)}${e.target.value}`, note: ready ? '' : r.note, on: ready })}>
                                {!TIMES.includes(r.when.slice(11)) && <option value={r.when.slice(11)}>{time12(r.when.slice(11))}</option>}
                                {TIMES.map((x) => <option key={x} value={x}>{time12(x)}</option>)}
                              </select>
                            </Labeled>
                            <Labeled text="Class name"><input className={field} value={r.title} maxLength={150} disabled={pending} onChange={(e) => set(r.key, { title: e.target.value })} /></Labeled>
                            {pick.accounts.length > 0 && (
                              <Labeled text="Zoom account">
                                <select className={field} value={r.account ?? ''} disabled={pending} onChange={(e) => set(r.key, { account: e.target.value ? Number(e.target.value) : null })}>
                                  <option value="">Main Zoom account</option>
                                  {pick.accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                                </select>
                              </Labeled>
                            )}
                            <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={r.record} disabled={pending} onChange={(e) => set(r.key, { record: e.target.checked, autoAdd: e.target.checked })} /> Record this class</label>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
          <footer className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line px-4 py-3.5 sm:px-5">
            <button type="button" className="btn-primary min-h-11 w-full justify-center sm:w-auto" disabled={pending || !on.length} onClick={confirm}>
              {pending ? 'Working…' : on.length ? `Make ${plural(on.length)}` : 'Nothing is ticked'}
            </button>
            <label className="flex min-h-11 items-center gap-2.5 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={rows.every((r) => r.notify)} disabled={pending} onChange={(e) => setDays((d) => ({ ...d, [date]: { ...d[date], rows: d[date].rows.map((r) => ({ ...r, notify: e.target.checked })) } }))} /> Tell the students
            </label>
            {plan.made.length > 0 && (
              <button type="button" onClick={() => setWide(!wide)} aria-expanded={wide} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-emerald-700 sm:ml-auto">
                <Check size={16} /> {plural(plan.made.length)} already made
              </button>
            )}
          </footer>
          {wide && plan.made.length > 0 && (
            <ul className="unfold border-t border-line px-4 py-3 text-sm text-muted sm:px-5">
              {plan.made.map((m, i) => <li key={i} className="py-1">{time12(m.when.slice(11))} · <bdi>{m.subject}</bdi> · {m.batch}</li>)}
            </ul>
          )}
        </>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`border-t border-line px-4 py-3 text-sm font-semibold sm:px-5 ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
    </section>
  );
}

export function Labeled({ text, children }: { text: string; children: React.ReactNode }) {
  return <label className="block min-w-0 text-xs font-semibold text-muted"><span className="mb-1 block">{text}</span>{children}</label>;
}

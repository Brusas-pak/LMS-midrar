'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CalendarDays, Clock, CloudUpload, Disc, Link2, Video, X } from 'lucide-react';

export type ClassInput = { title: string; when: string; minutes: number; account: number | null; record: boolean; autoAdd: boolean };
export type ZoomChoice = { id: number; label: string };

const LENGTHS = [45, 60, 90, 120];
const DAY = 86_400_000;
/** The day in Pakistan, `n` days from now, as the date box writes it. */
const dayFrom = (now: number, n: number) => new Date(now + 5 * 3_600_000 + n * DAY).toISOString().slice(0, 10);
const say = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString('en-US', { timeZone: 'UTC', ...o });
const clock = (t: number) => say(t, { hour: 'numeric', minute: '2-digit', hour12: true });
const long = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

/**
 * A live class, made or changed in one large window: the name, the day, the time and the length on the left, and what
 * students will get on the right. Mount it only while it is open. `accounts` is given for a new class only: the Zoom
 * account and the recording are chosen once, when the meeting is made.
 */
export function ClassDialog({ start, lead = 15, accounts, pending, error, onSave, onClose }: {
  start?: Partial<ClassInput>;
  lead?: number;
  accounts?: ZoomChoice[];
  pending: boolean;
  error: string;
  onSave: (c: ClassInput) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const id = useId();
  const [now] = useState(() => Date.now());
  const [title, setTitle] = useState(start?.title ?? '');
  const [date, setDate] = useState(start?.when?.slice(0, 10) ?? '');
  const [time, setTime] = useState(start?.when?.slice(11, 16) ?? '');
  const [minutes, setMinutes] = useState(String(start?.minutes ?? 60));
  const [account, setAccount] = useState('');
  const [record, setRecord] = useState(!!start?.record);
  const [autoAdd, setAutoAdd] = useState(!!start?.autoAdd);

  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    // On a phone the keyboard would cover the window before it is seen.
    if (matchMedia('(hover: hover)').matches) name.current?.focus();
    return () => d?.close();
  }, []);

  const at = date && time ? Date.parse(`${date}T${time}:00Z`) : NaN;
  const ready = !Number.isNaN(at);
  const past = ready && at - 5 * 3_600_000 < now - 10 * 60_000;
  const mins = Number(minutes);
  const days = Array.from({ length: 7 }, (_, i) => dayFrom(now, i));
  const missing = !title.trim() ? 'Write the class name' : !date ? 'Choose the day' : !time ? 'Choose the time' : !(mins >= 10 && mins <= 600) ? 'Length must be 10 to 600 minutes' : '';
  const edit = !accounts;

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (pending || missing) return;
    onSave({ title, when: `${date}T${time}`, minutes: mins, account: account ? Number(account) : null, record, autoAdd });
  };

  return (
    <dialog
      ref={box}
      className="class-dialog"
      aria-labelledby={`${id}-h`}
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose();
      }}
    >
      <form className="cd-in" onSubmit={save} noValidate>
        <header className="flex items-center gap-3.5 border-b border-line px-5 py-4 sm:px-7 sm:py-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-dark"><Video size={21} /></span>
          <div className="min-w-0 flex-1">
            <h2 id={`${id}-h`} className="text-xl font-bold tracking-tight">{edit ? 'Edit live class' : 'New live class'}</h2>
            <p className="text-sm text-muted">{edit ? 'Saved in Zoom too. Students keep the same link.' : 'The Zoom meeting is made for you.'}</p>
          </div>
          <button type="button" onClick={onClose} disabled={pending} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-paper transition hover:bg-line"><X size={18} /></button>
        </header>

        <div className="cd-body">
          <div className="space-y-7 p-5 sm:p-7">
            <div>
              <label htmlFor={`${id}-t`} className="cd-label">Class name</label>
              <input ref={name} id={`${id}-t`} dir="auto" className="input cd-field" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Lecture 5" />
            </div>

            <fieldset>
              <legend className="cd-label">Day</legend>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {days.map((d, i) => {
                  const t = Date.parse(`${d}T00:00Z`);
                  return (
                    <button key={d} type="button" aria-pressed={date === d} onClick={() => setDate(d)} className="cd-pick flex-col py-2.5">
                      <small>{i === 0 ? 'Today' : say(t, { weekday: 'short' })}</small>
                      <b className="text-xl leading-tight">{say(t, { day: 'numeric' })}</b>
                      <small>{say(t, { month: 'short' })}</small>
                    </button>
                  );
                })}
                <label className="cd-pick cd-other relative flex-col py-2.5" data-on={!!date && !days.includes(date)}>
                  <CalendarDays size={20} /><small>{date && !days.includes(date) ? say(Date.parse(`${date}T00:00Z`), { day: 'numeric', month: 'short' }) : 'Other'}</small>
                  <input type="date" aria-label="Another day" value={date} onChange={(e) => setDate(e.target.value)} className="absolute inset-0 h-full w-full opacity-0" />
                </label>
              </div>
              <label className="mt-3 hidden items-center gap-3 text-sm text-muted sm:flex">
                Or another day
                <input type="date" className="input !w-48" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
            </fieldset>

            <div className="grid gap-7 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-5">
              <div>
                <label htmlFor={`${id}-c`} className="cd-label">Time <span className="font-normal text-muted">(Pakistan)</span></label>
                <input id={`${id}-c`} type="time" className="input cd-field font-semibold tabular-nums" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
              <fieldset className="min-w-0">
                <legend className="cd-label">Length</legend>
                <div className="flex flex-wrap gap-2">
                  {LENGTHS.map((m) => (
                    <button key={m} type="button" aria-pressed={mins === m} onClick={() => setMinutes(String(m))} className="cd-pick min-h-13 px-3.5 text-sm font-semibold">{long(m)}</button>
                  ))}
                  <span className="relative">
                    <input type="number" inputMode="numeric" min={10} max={600} aria-label="Length in minutes" className="input cd-field !w-26 !pr-11 tabular-nums" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-muted">min</span>
                  </span>
                </div>
              </fieldset>
            </div>

            {accounts && (
              <>
                {accounts.length > 0 && (
                  <div>
                    <label htmlFor={`${id}-a`} className="cd-label">Zoom account</label>
                    <select id={`${id}-a`} className="input cd-field" value={account} onChange={(e) => setAccount(e.target.value)}>
                      <option value="">Main account</option>
                      {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  </div>
                )}
                <div>
                  <p className="cd-label">Recording</p>
                  <div className="divide-y divide-line rounded-2xl border border-line">
                    <Switch icon={<Disc size={19} />} on={record} label="Record in Zoom cloud" hint="Needs a paid Zoom plan." onChange={(v) => { setRecord(v); if (!v) setAutoAdd(false); }} />
                    <Switch icon={<CloudUpload size={19} />} on={autoAdd} label="Add the recording here by itself" hint={autoAdd ? 'It comes into this section after the class.' : 'Off: you upload the video yourself.'} onChange={(v) => { setAutoAdd(v); if (v) setRecord(true); }} />
                  </div>
                </div>
              </>
            )}
          </div>

          <aside className="cd-side">
            <p className="text-sm font-semibold text-muted">Students will see</p>
            <div className="mt-3 rounded-3xl bg-[#1d1b19] p-5 text-white">
              <p className="line-clamp-3 break-words text-xl font-bold leading-snug tracking-tight" dir="auto">{title.trim() || <span className="text-white/45">Class name</span>}</p>
              <ul className="mt-5 space-y-3.5 text-[15px]">
                <Line icon={<CalendarDays size={18} />}>{date ? say(Date.parse(`${date}T00:00Z`), { weekday: 'long', day: 'numeric', month: 'long' }) : <i>Day</i>}</Line>
                <Line icon={<Clock size={18} />}>{ready ? <>{clock(at)}{mins >= 10 && <span className="text-white/60"> · {long(mins)}</span>}</> : <i>Time</i>}</Line>
                <Line icon={<Link2 size={18} />}>{ready ? <>Opens at <b className="text-[#ffb87a]">{clock(at - lead * 60_000)}</b></> : <i>Link opens {lead} min before</i>}</Line>
              </ul>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              {edit ? 'If the day or time changes, students get a new message on their phone.' : 'Students of this batch get a message on their phone as soon as it is made.'}
            </p>
          </aside>
        </div>

        <footer className="border-t border-line px-5 py-4 sm:px-7">
          {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className={`w-full text-sm sm:w-auto sm:flex-1 ${past ? 'font-semibold text-amber-700' : 'text-muted'}`}>
              {missing || (past ? 'This time has already passed' : (
                <>
                  <b className="text-ink">{say(at, { weekday: 'short', day: 'numeric', month: 'short' })}, {clock(at)}</b> · link opens at {clock(at - lead * 60_000)}
                </>
              ))}
            </p>
            <button type="button" className="btn-ghost min-h-12 flex-1 px-5 sm:flex-none" onClick={onClose} disabled={pending}>Cancel</button>
            <button type="submit" className="btn-primary min-h-12 flex-[2] px-6 sm:flex-none" disabled={pending || !!missing || (past && !edit)}>
              {pending ? (edit ? 'Saving…' : 'Creating in Zoom…') : edit ? 'Save changes' : 'Create class'}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}

const Line = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <li className="flex items-center gap-3 [&_i]:not-italic [&_i]:text-white/45"><span className="text-brand">{icon}</span><span className="min-w-0">{children}</span></li>
);

function Switch({ icon, on, onChange, label, hint }: { icon: ReactNode; on: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left">
      <span className={on ? 'text-brand-dark' : 'text-muted'}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-brand' : 'bg-line'}`}>
        <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-sm transition ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, ChevronDown, FileUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { subjectsFor } from '@/app/actions/schedule';
import { chooseAskHour, dropTimetable, keepTimetable, matchTimetable, type Pickers } from '@/app/actions/timetable';
import type { SavedTimetable, TimetableRow } from '@/lib/timetable';
import { DAY_NAMES, parseTimetable } from '@/lib/timetableParse';
import { field, time12, TIMES } from '../time';
import { Labeled } from '../TimetableDay';

type Row = TimetableRow & { key: number };
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const EVES = [0, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const DAYS = [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const keyed = (rows: TimetableRow[]) => rows.map((r, i) => ({ ...r, key: i }));
const problem = (r: Row) => (!r.batchId ? 'Pick the batch.' : !r.subjectId ? 'Pick the subject.' : r.check);

/** The weekly timetable: read from a file in this browser, looked over by the admin, then saved. */
export function TimetableEditor({ saved, pick, hours, linked }: { saved: SavedTimetable | null; pick: Pickers; hours: { eve: number; day: number }; linked: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const next = useRef(1000);
  const [name, setName] = useState(saved?.name ?? '');
  const [rows, setRows] = useState<Row[]>(() => keyed(saved?.rows ?? []));
  const [subjects, setSubjects] = useState(pick.subjects);
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [only, setOnly] = useState(false);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(hours);
  const pickHour = (which: 'eve' | 'day', h: number) => {
    const was = ask;
    setAsk({ ...ask, [which]: h });
    start(async () => {
      const r = await chooseAskHour(which, h);
      if (!r.ok) {
        setAsk(was);
        setError(r.error ?? '');
      }
    });
  };
  const [sure, setSure] = useState(false);

  const read = (f: File | undefined) => {
    if (!f) return;
    start(async () => {
      setError('');
      // Read here, in the browser: only the classes go to the server, never the file.
      const { linesOfFile, TimetableFileError } = await import('@/lib/timetableFile');
      try {
        const found = parseTimetable(await linesOfFile(f.name, new Uint8Array(await f.arrayBuffer())));
        if (!found.length) return setError('No classes were found in this file. Each class needs its day and time in a table.');
        const res = await matchTimetable(found);
        if (!res.ok) return setError(res.error);
        setSubjects((s) => ({ ...s, ...res.pick.subjects }));
        setRows(keyed(res.rows));
        setName(f.name.slice(0, 150));
        setDirty(true);
        setOpen(null);
        setOnly(false);
      } catch (e) {
        setError(e instanceof TimetableFileError ? e.message : 'This file could not be read. Save it again as .docx or PDF and choose it once more.');
      }
    });
  };

  const set = (key: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setDirty(true);
  };
  const toBatch = (r: Row, id: number | null) =>
    start(async () => {
      const list = id ? subjects[String(id)] ?? (await subjectsFor(id)) : [];
      if (id) setSubjects((s) => ({ ...s, [String(id)]: list }));
      const label = subjects[String(r.batchId)]?.find((s) => s.id === r.subjectId)?.label ?? r.subject;
      const same = list.find((s) => s.label.toLowerCase() === label.toLowerCase()) ?? (list.length === 1 ? list[0] : undefined);
      set(r.key, { batchId: id, subjectId: same?.id ?? null, check: '' });
    });
  const add = (day: number) => {
    const key = next.current++;
    setRows((rs) => [...rs, { key, day, time: '19:30', course: '', semester: null, subject: '', teacher: '', ta: false, check: '', batchId: null, subjectId: null }]);
    setDirty(true);
    setOnly(false);
    setOpen(key);
  };
  const save = () =>
    start(async () => {
      setError('');
      const res = await keepTimetable(name, rows.map((r) => ({ ...r, subject: subjects[String(r.batchId)]?.find((s) => s.id === r.subjectId)?.label ?? r.subject })));
      if (!res.ok) return setError(res.error ?? 'Not saved. Try again.');
      setDirty(false);
      router.push('/admin/schedule');
    });

  const look = rows.filter(problem).length;
  const shown = only && look ? rows.filter((r) => problem(r) || r.key === open) : rows;
  const picker = <input ref={file} type="file" className="hidden" accept=".docx,.pdf,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} />;

  if (!rows.length)
    return (
      <section className="card px-5 py-12 text-center" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); read(e.dataTransfer.files[0]); }}>
        {picker}
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand-dark"><CalendarDays size={26} /></span>
        <h2 className="mt-4 text-lg font-bold tracking-tight">Add the weekly timetable</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">Choose the office&apos;s Word file (.docx) or PDF once. You look it over, and from then on each day&apos;s classes are suggested in Daily schedule and on WhatsApp.</p>
        <button type="button" className="btn-primary mx-auto mt-5 min-h-11" disabled={pending} onClick={() => file.current?.click()}><FileUp size={16} /> {pending ? 'Reading…' : 'Choose the file'}</button>
        {error && <p role="alert" className="mx-auto mt-4 max-w-md text-sm font-medium text-red-600">{error}</p>}
      </section>
    );

  return (
    <div className="space-y-4">
      {picker}
      <section className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-dark"><CalendarDays size={20} /></span>
        <div className="min-w-0 flex-1 basis-52">
          <p className="break-words text-sm font-semibold">{name}</p>
          <p className="text-xs text-muted">{rows.length} classes a week{!dirty && saved ? ` · saved ${new Date(saved.at).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'long', year: 'numeric' })}` : ' · not saved yet'}</p>
        </div>
        <button type="button" className="btn-ghost min-h-11 w-full justify-center sm:w-auto" disabled={pending} onClick={() => file.current?.click()}><FileUp size={16} /> {pending ? 'Working…' : 'Choose a new file'}</button>
        {look > 0 && (
          <button type="button" aria-pressed={only} onClick={() => setOnly(!only)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-2 text-left text-sm font-semibold text-amber-800">
            {look} {look === 1 ? 'class needs' : 'classes need'} a look <span className="shrink-0 text-xs underline">{only ? 'Show all' : 'Show only these'}</span>
          </button>
        )}
        {error && !dirty && <p role="alert" className="w-full text-sm font-medium text-red-600">{error}</p>}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {WEEK.filter((d) => !only || shown.some((r) => r.day === d)).map((d) => {
          const list = shown.filter((r) => r.day === d).sort((a, b) => a.time.localeCompare(b.time) || a.key - b.key);
          return (
            <section key={d} className="card min-w-0">
              <header className="flex items-center justify-between gap-3 border-b border-line py-1.5 pl-4 pr-2 sm:pl-5">
                <h2 className="text-[15px] font-bold tracking-tight">{DAY_NAMES[d]} <span className="text-xs font-medium text-muted">{list.length || 'no class'}</span></h2>
                <button type="button" onClick={() => add(d)} className="tap inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted hover:text-ink" aria-label={`Add a class on ${DAY_NAMES[d]}`}><Plus size={15} /> Add</button>
              </header>
              <ul className="divide-y divide-line">
                {list.map((r) => {
                  const subs = subjects[String(r.batchId)] ?? [];
                  const subject = subs.find((s) => s.id === r.subjectId)?.label ?? r.subject;
                  const batch = r.batchId ? pick.batches.find((b) => b.id === r.batchId)?.label.split(' · ').slice(1).join(' · ') : '';
                  const p = problem(r);
                  const edit = open === r.key;
                  return (
                    <li key={r.key} className="px-4 sm:px-5">
                      <button type="button" aria-expanded={edit} onClick={() => setOpen(edit ? null : r.key)} className="grid min-h-14 w-full grid-cols-[4.75rem_minmax(0,1fr)_auto] items-center gap-2 py-2 text-left">
                        <b className="text-sm tabular-nums">{time12(r.time)}</b>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold"><bdi>{subject || 'New class'}</bdi>{r.ta && <span className="ml-2 rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-muted">T.A.</span>}</span>
                          <span className="block text-xs text-muted">{batch || [r.course, r.semester ? `Sem-${r.semester}` : ''].filter(Boolean).join(' · ')}{r.teacher && <>{(batch || r.course || r.semester) && ' · '}<bdi>{r.teacher}</bdi></>}</span>
                          {p && <span className="mt-0.5 block text-xs font-semibold text-amber-700 dark:text-amber-300">{p}</span>}
                        </span>
                        {edit ? <ChevronDown size={16} className="rotate-180 text-muted" /> : <Pencil size={14} className="text-muted" />}
                      </button>
                      {edit && (
                        <div className="unfold mb-4 grid gap-3 rounded-2xl bg-paper p-3.5 sm:grid-cols-2">
                          <Labeled text="Batch">
                            <select className={field} value={r.batchId ?? ''} disabled={pending} onChange={(e) => toBatch(r, e.target.value ? Number(e.target.value) : null)}>
                              <option value="">Pick the batch…</option>
                              {pick.batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                            </select>
                          </Labeled>
                          <Labeled text="Subject">
                            <select className={field} value={r.subjectId ?? ''} disabled={pending || !r.batchId} onChange={(e) => set(r.key, { subjectId: e.target.value ? Number(e.target.value) : null })}>
                              <option value="">Pick the subject…</option>
                              {subs.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                            </select>
                          </Labeled>
                          <Labeled text="Day">
                            <select className={field} value={r.day} disabled={pending} onChange={(e) => set(r.key, { day: Number(e.target.value), check: '' })}>
                              {WEEK.map((x) => <option key={x} value={x}>{DAY_NAMES[x]}</option>)}
                            </select>
                          </Labeled>
                          <Labeled text="Time (Pakistan)">
                            <select className={field} value={r.time} disabled={pending} onChange={(e) => set(r.key, { time: e.target.value, check: '' })}>
                              {!TIMES.includes(r.time) && <option value={r.time}>{time12(r.time)}</option>}
                              {TIMES.map((x) => <option key={x} value={x}>{time12(x)}</option>)}
                            </select>
                          </Labeled>
                          <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={r.ta} disabled={pending} onChange={(e) => set(r.key, { ta: e.target.checked })} /> T.A. class</label>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {r.check && r.subjectId && <button type="button" className="btn-ghost min-h-11" onClick={() => set(r.key, { check: '' })}>It is right</button>}
                            <button type="button" className="tap inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-red-600" onClick={() => { setRows((rs) => rs.filter((x) => x.key !== r.key)); setDirty(true); }}><Trash2 size={15} /> Take out</button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {saved && !dirty && (
        <section className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-sm font-semibold">WhatsApp assistant asks</h2>
            <p className="text-xs text-muted">{linked ? 'It sends the list. Classes are made only when you answer yes.' : 'WhatsApp is not connected yet (System settings).'}</p>
          </div>
          {([['eve', 'The evening before', EVES], ['day', 'On the day, if not made yet', DAYS]] as const).map(([which, label, list]) => (
            <label key={which} className="grid gap-1 text-xs font-semibold text-muted max-sm:w-full">
              {label}
              <select className={`${field} sm:!w-48`} value={ask[which]} disabled={pending} onChange={(e) => pickHour(which, Number(e.target.value))}>
                {list.map((h) => <option key={h} value={h}>{h ? `At ${time12(`${String(h).padStart(2, '0')}:00`)}` : 'Do not ask'}</option>)}
              </select>
            </label>
          ))}
          <button type="button" disabled={pending} onClick={() => (sure ? start(async () => { await dropTimetable(); router.refresh(); }) : setSure(true))} className={`min-h-11 text-sm font-semibold ${sure ? 'text-red-600' : 'text-muted hover:text-red-600'}`}>{sure ? 'Yes, stop suggesting classes' : 'Stop using this timetable'}</button>
        </section>
      )}

      {dirty && (
        <div className="save-bar">
          <div className="flex flex-wrap items-center justify-end gap-3">
            <p role={error ? 'alert' : undefined} className={`min-w-0 flex-1 basis-40 text-sm ${error ? 'font-medium text-red-600' : 'text-muted'}`}>{error || (look ? `${look} still need a look. They are asked again on their day.` : saved ? 'The earlier timetable is kept in the records.' : 'No class is made yet.')}</p>
            <button type="button" className="btn-ghost min-h-11" disabled={pending} onClick={() => { setRows(keyed(saved?.rows ?? [])); setName(saved?.name ?? ''); setDirty(false); setError(''); setOpen(null); setOnly(false); }}>Undo</button>
            <button type="button" className="btn-primary min-h-11" disabled={pending} onClick={save}>{pending ? 'Working…' : 'Save the timetable'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

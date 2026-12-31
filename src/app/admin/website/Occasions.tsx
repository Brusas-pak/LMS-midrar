'use client';

import { useState, useTransition } from 'react';
import { Archive, Eye, PartyPopper, Pencil, Play, Plus } from 'lucide-react';
import { archiveOccasion, saveOccasion, setOccasionOn } from '@/app/actions/occasions';
import type { ActionResult } from '@/app/actions/courses';
import { previewOccasion } from '@/components/Occasion';
import { IconBtn } from '@/components/tree';
import { cleanOccasion, EFFECTS, MAX_DAYS, type OccasionInput } from '@/lib/occasion';
import { removeRow } from '@/lib/removeRow';

export type OccasionRow = OccasionInput & { id: number; visible: boolean; time: 'now' | 'waits' | 'over' };

const EMPTY: OccasionInput = { title: '', note: '', effect: 'petals', link: '', button: '', starts: '', ends: '' };
/** Words to start from. They only fill the form. */
const IDEAS: { label: string; v: Partial<OccasionInput> }[] = [
  { label: 'Ramadan', v: { title: 'Ramadan is coming', note: 'May Allah let us reach it and accept our worship.', effect: 'lanterns' } },
  { label: 'Eid', v: { title: 'Eid Mubarak', note: 'Taqabbal Allahu minna wa minkum.', effect: 'moon' } },
  { label: 'New course', v: { title: 'A new course is starting', note: 'Admissions are open now.', effect: 'confetti', link: '/#courses', button: 'See the courses' } },
];

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const show = (v: OccasionInput) => previewOccasion({ id: 0, title: v.title.trim() || 'Your title', note: v.note, effect: v.effect, link: v.link, button: v.button });

export function Occasions({ rows }: { rows: OccasionRow[] }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (!r.ok) setError(r.error);
    });
  const now = rows.find((r) => r.id === editing);
  if (editing === 'new' || now) return <Editor key={String(editing)} initial={now ?? EMPTY} id={now?.id ?? null} onDone={() => setEditing(null)} />;
  const running = rows.filter((r) => r.visible && r.time === 'now');

  return (
    <div className="space-y-4">
      <button type="button" className="btn-primary min-h-11" onClick={() => setEditing('new')}><Plus size={16} /> Add an occasion</button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {running.length > 1 && <p className="text-sm text-amber-700">More than one is on today. People see only “{running[0].title}”, the one that started last.</p>}
      {rows.length === 0 && (
        <div className="card p-8 text-center text-sm text-muted"><PartyPopper className="mx-auto mb-2 text-brand" size={30} /> No occasions yet. The LMS opens as always.</div>
      )}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4">
        {rows.map((o) => (
          <li key={o.id} className="card flex flex-col p-4">
            <p className="font-semibold">{o.title}</p>
            {o.note && <p className="mt-0.5 text-sm text-muted">{o.note}</p>}
            <p className="mt-2 text-sm">{EFFECTS.find((e) => e.id === o.effect)?.label} · {o.starts === o.ends ? day(o.starts) : `${day(o.starts)} to ${day(o.ends)}`}</p>
            <p className={`mt-0.5 text-xs font-semibold ${o.visible && o.time !== 'over' ? 'text-emerald-700' : 'text-amber-700'}`}>
              {o.time === 'over' ? 'Over: its last day has passed' : !o.visible ? 'Off: nobody sees it' : o.time === 'now' ? 'On now' : `On: starts by itself on ${day(o.starts)}`}
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-1 pt-3">
              <button type="button" className={o.visible ? 'btn-ghost' : 'btn-primary'} disabled={pending || (o.time === 'over' && !o.visible)} onClick={() => run(() => setOccasionOn(o.id, !o.visible))}>{o.visible ? 'Switch off' : 'Switch on'}</button>
              <span className="ml-auto flex">
                <IconBtn label="Preview" onClick={() => show(o)}><Play size={14} /></IconBtn>
                <IconBtn label="Edit" onClick={() => setEditing(o.id)}><Pencil size={14} /></IconBtn>
                <IconBtn label="Archive" onClick={(e) => { const at = e.currentTarget; run(() => removeRow(at, { title: `Archive “${o.title}”?`, text: 'It is switched off and hidden, not deleted.', word: 'Archive' }, () => archiveOccasion(o.id))); }} disabled={pending}><Archive size={14} /></IconBtn>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Editor({ initial, id, onDone }: { initial: OccasionInput; id: number | null; onDone: () => void }) {
  const [v, setV] = useState<OccasionInput>({ title: initial.title, note: initial.note, effect: initial.effect, link: initial.link, button: initial.button, starts: initial.starts, ends: initial.ends });
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const set = (p: Partial<OccasionInput>) => setV((x) => ({ ...x, ...p }));
  return (
    <form
      className="card max-w-2xl space-y-5 p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const c = cleanOccasion(v);
        if (!c.ok) return setError(c.error);
        start(async () => {
          setError('');
          const r = await saveOccasion(id, v);
          if (r.ok) onDone();
          else setError(r.error);
        });
      }}
    >
      <h2 className="text-lg font-bold tracking-tight">{id === null ? 'New occasion' : 'Edit occasion'}</h2>
      {id === null && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">Start from:</span>
          {IDEAS.map((x) => <button key={x.label} type="button" className="btn-ghost" onClick={() => setV({ ...EMPTY, starts: v.starts, ends: v.ends, ...x.v })}>{x.label}</button>)}
        </div>
      )}
      <label className="block"><span className="label">Title</span><input className="input" required dir="auto" value={v.title} maxLength={60} placeholder="Eid Mubarak" onChange={(e) => set({ title: e.target.value })} /></label>
      <label className="block"><span className="label">Short note (optional)</span><textarea className="input min-h-20" dir="auto" value={v.note} maxLength={240} onChange={(e) => set({ note: e.target.value })} /></label>
      <fieldset>
        <legend className="label">What falls over the page</legend>
        <div className="flex flex-wrap gap-2">
          {EFFECTS.map((x) => (
            <label key={x.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold ${v.effect === x.id ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line'}`}>
              <input type="radio" name="effect" className="accent-[var(--color-brand)]" checked={v.effect === x.id} onChange={() => set({ effect: x.id })} /> {x.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">First day</span><input type="date" className="input" required value={v.starts} onChange={(e) => set({ starts: e.target.value })} /></label>
        <label className="block"><span className="label">Last day ({MAX_DAYS} days at most)</span><input type="date" className="input" required min={v.starts || undefined} value={v.ends} onChange={(e) => set({ ends: e.target.value })} /></label>
        <label className="block"><span className="label">Button leads to (optional)</span><input className="input" value={v.link} maxLength={300} placeholder="/courses/43 or https://…" onChange={(e) => set({ link: e.target.value })} /></label>
        <label className="block"><span className="label">Words on the button</span><input className="input" value={v.button} maxLength={30} placeholder="See the course" onChange={(e) => set({ button: e.target.value })} /></label>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary min-h-11" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn-ghost min-h-11" onClick={() => show(v)}><Eye size={16} /> Preview</button>
        <button type="button" className="btn-ghost min-h-11" onClick={onDone}>Cancel</button>
        {id === null && <span className="text-sm text-muted">It stays off until you switch it on.</span>}
      </div>
    </form>
  );
}

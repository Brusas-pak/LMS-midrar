'use client';

import { removeRow } from '@/lib/removeRow';
import { useMemo, useState, useTransition } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, RotateCcw, Search, Trash2, UserRound } from 'lucide-react';
import { archiveInstructor, moveInstructor, restoreInstructor, saveInstructor, setInstructorVisible, type InstructorInput } from '@/app/actions/instructors';
import type { ActionResult } from '@/app/actions/courses';
import { ImageUpload, imgUrl } from '@/components/ImageUpload';
import { IconBtn } from '@/components/tree';

export type InstructorRow = InstructorInput & { id: number; visible: boolean };
export type CourseOption = { id: number; title: string; group: string };

const EMPTY: InstructorInput = { name: '', title: '', qualifications: '', bio: '', imageKey: null, counsellor: false, courseIds: [], userId: null };
export type TrainerOption = { id: number; name: string };

export function Instructors({ rows, deleted, courses, trainers }: { rows: InstructorRow[]; deleted: { id: number; name: string; title: string }[]; courses: CourseOption[]; trainers: TrainerOption[] }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const courseName = useMemo(() => new Map(courses.map((c) => [c.id, c.title])), [courses]);
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (!r.ok) setError(r.error);
    });

  return (
    <div className="space-y-4">
      {editing === null && (
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} /> Add instructor
        </button>
      )}
      {editing === 'new' && <Editor initial={EMPTY} id={null} courses={courses} trainers={trainers} onDone={() => setEditing(null)} />}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {rows.length === 0 && editing !== 'new' && (
        <div className="card p-8 text-center text-sm text-muted">
          <UserRound className="mx-auto mb-2 text-brand" size={30} />
          No instructors yet. Until you add some, the home page lists the trainers of published batches.
        </div>
      )}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((t, i) =>
          editing === t.id ? (
            <li key={t.id} className="sm:col-span-2 lg:col-span-3">
              <Editor initial={t} id={t.id} courses={courses} trainers={trainers} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={t.id} className={`card p-4 ${t.visible ? '' : 'opacity-60'}`}>
              <div className="flex items-center gap-3">
                <Photo imageKey={t.imageKey} name={t.name} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{t.name}</p>
                  <p className="truncate text-xs font-semibold text-brand-dark">{t.title || 'No title'}</p>
                </div>
              </div>
              {t.qualifications && <p className="mt-3 line-clamp-2 text-xs text-muted">{t.qualifications}</p>}
              <p className="mt-2 text-xs text-muted">
                {t.courseIds.length ? [...new Set(t.courseIds.map((id) => courseName.get(id) ?? '').filter(Boolean))].join(' · ') : 'No courses picked'}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[12px] font-semibold">
                {t.counsellor && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-brand-dark">Counsellor</span>}
                {!t.userId && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">No trainer login</span>}
                {!t.visible && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">Hidden</span>}
              </div>
              <div className="mt-3 flex items-center gap-0.5">
                <IconBtn label="Move up" onClick={() => run(() => moveInstructor(t.id, 'up'))} disabled={pending || i === 0}>
                  <ArrowUp size={14} />
                </IconBtn>
                <IconBtn label="Move down" onClick={() => run(() => moveInstructor(t.id, 'down'))} disabled={pending || i === rows.length - 1}>
                  <ArrowDown size={14} />
                </IconBtn>
                <IconBtn label={t.visible ? 'Hide from the website' : 'Show on the website'} onClick={() => run(() => setInstructorVisible(t.id, !t.visible))} disabled={pending}>
                  {t.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </IconBtn>
                <IconBtn label="Edit" onClick={() => setEditing(t.id)}>
                  <Pencil size={14} />
                </IconBtn>
                <button
                  type="button"
                  aria-label={`Delete ${t.name}`}
                  onClick={(e) => { const at = e.currentTarget; run(() => removeRow(at, { title: `Delete “${t.name}”?`, text: 'They leave the website at once. You can restore them under “Deleted instructors”. Their trainer login is not touched.' }, () => archiveInstructor(t.id))); }}
                  disabled={pending}
                  className="ml-auto flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            </li>
          )
        )}
      </ul>

      {deleted.length > 0 && (
        <details className="card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Deleted instructors ({deleted.length})</summary>
          <p className="mt-1 text-xs text-muted">Not on the website. Restore brings back the photo, details and courses.</p>
          <ul className="mt-3 divide-y divide-line">
            {deleted.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{d.name}</p>
                  {d.title && <p className="truncate text-xs text-muted">{d.title}</p>}
                </div>
                <button type="button" aria-label={`Restore ${d.name}`} className="btn-ghost shrink-0" disabled={pending} onClick={() => run(() => restoreInstructor(d.id))}>
                  <RotateCcw size={14} /> Restore
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Photo({ imageKey, name }: { imageKey: string | null; name: string }) {
  if (imageKey)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imgUrl(imageKey)} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-brand" />;
  return (
    <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand-dark">
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

function Editor({ initial, id, courses, trainers, onDone }: { initial: InstructorInput; id: number | null; courses: CourseOption[]; trainers: TrainerOption[]; onDone: () => void }) {
  const [v, setV] = useState<InstructorInput>({ ...initial });
  const [find, setFind] = useState('');
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const set = (k: 'name' | 'title' | 'qualifications' | 'bio') => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const shown = courses.filter((c) => `${c.group} ${c.title}`.toLowerCase().includes(find.trim().toLowerCase()));
  const groups = [...new Set(shown.map((c) => c.group))];
  const toggle = (cid: number) =>
    setV({ ...v, courseIds: v.courseIds.includes(cid) ? v.courseIds.filter((x) => x !== cid) : [...v.courseIds, cid] });

  return (
    <div className="card grid gap-5 p-5 md:grid-cols-[220px_1fr]">
      <div>
        <span className="label">Photo</span>
        <ImageUpload value={v.imageKey} onChange={(k) => setV({ ...v, imageKey: k })} disabled={pending} />
        <p className="mt-2 text-xs text-muted">A square photo looks best; it is shown in a circle.</p>
      </div>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Name</label>
            <input className="input" value={v.name} onChange={set('name')} maxLength={80} placeholder="Shaykh Adeel Arfeen" />
          </div>
          <div>
            <label className="label">Title</label>
            <input className="input" value={v.title} onChange={set('title')} maxLength={80} placeholder="Islamic Finance Scholar" />
          </div>
        </div>
        <div>
          <label className="label">Qualifications (short)</label>
          <textarea className="input min-h-16" value={v.qualifications} onChange={set('qualifications')} maxLength={600} placeholder="Dars-e-Nizami, MA Islamic Studies…" />
        </div>
        <div>
          <label className="label">About (a few lines)</label>
          <textarea className="input min-h-20" value={v.bio} onChange={set('bio')} maxLength={1200} />
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-4 w-4 accent-[#f48a33]" checked={v.counsellor} onChange={(e) => setV({ ...v, counsellor: e.target.checked })} />
          Also a counsellor (can be chosen on the counseling page)
        </label>
        <label className="block">
          <span className="label">Trainer login</span>
          <select className="input" value={v.userId ?? ''} onChange={(e) => setV({ ...v, userId: Number(e.target.value) || null })}>
            <option value="">No login</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <span className="mt-1 block text-xs text-muted">When this trainer is ticked under Teachers in a batch, this profile shows on that batch&rsquo;s page.</span>
        </label>
        <div>
          <span className="label">Teaches ({v.courseIds.length})</span>
          <div className="rounded-xl border border-line">
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <Search size={15} className="text-muted" />
              <input className="w-full bg-transparent text-sm outline-none" placeholder="Find a course…" value={find} onChange={(e) => setFind(e.target.value)} />
            </div>
            <div className="max-h-56 overflow-y-auto p-2">
              {groups.length === 0 && <p className="px-2 py-1 text-xs text-muted">No course matches.</p>}
              {groups.map((g) => (
                <div key={g} className="mb-1">
                  <p className="px-2 pt-1 text-[12px] font-bold uppercase tracking-wide text-muted">{g}</p>
                  {shown
                    .filter((c) => c.group === g)
                    .map((c) => (
                      <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-paper">
                        <input type="checkbox" className="h-4 w-4 accent-[#f48a33]" checked={v.courseIds.includes(c.id)} onChange={() => toggle(c.id)} />
                        {c.title}
                      </label>
                    ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError('');
                const r = await saveInstructor(id, v);
                if (r.ok) onDone();
                else setError(r.error);
              })
            }
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn-ghost" onClick={onDone}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

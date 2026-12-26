'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { GraduationCap } from 'lucide-react';
import { setSubjectTrainers } from '@/app/actions/courses';
import { Drawer } from '@/components/Drawer';

export type Teacher = { id: number; name: string; email: string; inBatch: boolean };

/** Who teaches the open subject, and the list to choose them from (office only). */
export function SubjectTeachers({ subjectId, subject, all, chosen, closed, alone }: {
  subjectId: number; subject: string; all: Teacher[]; chosen: number[];
  /** Somebody was chosen, but their login is off: no teacher can open it now. */
  closed: boolean;
  /** The batch has one subject, or one teacher: nothing has to be chosen. */
  alone: boolean;
}) {
  const [open, setOpen] = useState(false);
  const names = all.filter((t) => chosen.includes(t.id)).map((t) => t.name);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-paper px-3.5 py-2.5 text-sm">
      <GraduationCap size={17} className="shrink-0 text-brand" aria-hidden />
      <p className="min-w-0 flex-1 basis-48">
        {names.length ? (
          <span className="font-semibold">{names.join(', ')}</span>
        ) : closed ? (
          <span className="text-red-700 dark:text-red-300">The teacher&rsquo;s login is off. Choose another teacher.</span>
        ) : alone ? (
          <span className="text-muted">Open to this batch&rsquo;s teachers.</span>
        ) : (
          <span className="text-amber-800 dark:text-amber-200">No teacher chosen yet, so every teacher of this batch sees this subject.</span>
        )}
      </p>
      <button type="button" className="btn-ghost min-h-11 border border-line bg-surface sm:min-h-9" onClick={() => setOpen(true)}>
        {names.length ? 'Change teacher' : 'Choose teacher'}
      </button>
      {open && <Pick subjectId={subjectId} subject={subject} all={all} chosen={chosen} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Pick({ subjectId, subject, all, chosen, onClose }: { subjectId: number; subject: string; all: Teacher[]; chosen: number[]; onClose: () => void }) {
  const router = useRouter();
  const [picked, setPicked] = useState(chosen);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const changed = [...picked].sort().join() !== [...chosen].sort().join();
  const save = () =>
    start(async () => {
      setError('');
      const r = await setSubjectTrainers(subjectId, picked).catch(() => null);
      if (!r?.ok) return setError(r?.error || 'No connection. Nothing was changed; try again.');
      onClose();
      router.refresh();
    });
  const list = [...all].sort((a, b) => Number(b.inBatch) - Number(a.inBatch));
  return (
    <Drawer
      title="Teachers of this subject"
      sub={subject}
      icon={<GraduationCap size={18} />}
      onClose={onClose}
      foot={
        <>
          <button type="button" data-close className="btn-ghost min-h-11 justify-center" disabled={pending}>Close</button>
          <button type="button" className="btn-primary min-h-11 justify-center" disabled={pending || !changed} onClick={save}>{pending ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <p className="text-sm text-muted">Only they see this subject in their account, and only their names show on its classes.</p>
      {all.length === 0 && <p className="text-sm text-muted">No teachers yet. Add a user with the Trainer role first.</p>}
      <fieldset disabled={pending} className="mt-3 divide-y divide-line rounded-xl border border-line">
        <legend className="sr-only">Teachers</legend>
        {list.map((t) => (
          <label key={t.id} className="flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2 hover:bg-paper">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-[#f48a33]"
              checked={picked.includes(t.id)}
              onChange={() => setPicked(picked.includes(t.id) ? picked.filter((x) => x !== t.id) : [...picked, t.id])}
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium" dir="auto">{t.name}</span>
              <span className="block truncate text-xs text-muted">{t.email}</span>
            </span>
            {t.inBatch && <span className="shrink-0 text-xs text-muted">In this batch</span>}
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    </Drawer>
  );
}

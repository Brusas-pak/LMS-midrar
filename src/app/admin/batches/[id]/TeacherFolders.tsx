'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, FolderPlus } from 'lucide-react';
import { setTeacherFolders } from '@/app/actions/content';

/** Office only: the folders of this subject in which its teacher may add files and links. */
export function TeacherFolders({ subjectId, folders, more }: { subjectId: number; folders: { id: number; title: string; on: boolean }[]; /** the batch has other subjects */ more: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [on, setOn] = useState(() => folders.filter((f) => f.on).map((f) => f.id));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = (next: number[], all: boolean) => {
    const was = on;
    setOn(next);
    start(async () => {
      const r = await setTeacherFolders(subjectId, next, all).catch(() => null);
      if (!r?.ok) {
        setOn(was);
        return setMsg({ ok: false, text: r?.error || 'No connection. Nothing was changed; try again.' });
      }
      setMsg({ ok: true, text: all ? 'Saved for every subject of this batch.' : 'Saved.' });
      router.refresh();
    });
  };
  return (
    <fieldset className="rounded-xl bg-paper px-3.5 py-3" disabled={pending}>
      <legend className="sr-only">Folders the teacher can add content to</legend>
      <p className="flex items-center gap-3 text-sm font-semibold" aria-hidden><FolderPlus size={17} className="shrink-0 text-brand" /> Teacher can add content in</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {folders.map((f) => {
          const yes = on.includes(f.id);
          return (
            <label key={f.id} className={`tap flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-medium focus-within:ring-2 focus-within:ring-brand sm:min-h-9 ${yes ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-surface text-muted hover:text-ink'}`}>
              <input type="checkbox" className="sr-only" checked={yes} onChange={() => save(yes ? on.filter((x) => x !== f.id) : [...on, f.id], false)} />
              {yes ? <Check size={15} strokeWidth={3} /> : <span className="h-3.5 w-3.5 rounded-full border-2 border-line" />}
              {f.title}
            </label>
          );
        })}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 text-xs text-muted">
        <p className="min-w-0 flex-1 basis-56">{on.length ? 'They add files and links there, and change or remove only their own. Live classes and exams stay with the office.' : 'Tick a folder and the teacher can add files and links in it.'}</p>
        {more && <button type="button" className="min-h-11 font-semibold text-brand-dark hover:underline sm:min-h-8" onClick={() => save(on, true)}>Same in every subject</button>}
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-xs font-semibold ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
    </fieldset>
  );
}

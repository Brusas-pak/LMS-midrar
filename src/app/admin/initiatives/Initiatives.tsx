'use client';

import { removeRow } from '@/lib/removeRow';
import { useState, useTransition } from 'react';
import { Archive, ArrowDown, ArrowUp, Eye, EyeOff, HeartHandshake, Pencil, Plus } from 'lucide-react';
import { archiveInitiative, moveInitiative, saveInitiative, setInitiativeVisible } from '@/app/actions/initiatives';
import type { ActionResult } from '@/app/actions/courses';
import { ImageUpload, imgUrl } from '@/components/ImageUpload';
import { IconBtn } from '@/components/tree';

export type Initiative = { id: number; title: string; summary: string; details: string; imageKey: string | null; linkUrl: string; visible: boolean };

const EMPTY = { title: '', summary: '', details: '', imageKey: null as string | null, linkUrl: '' };

export function Initiatives({ rows, canEdit }: { rows: Initiative[]; canEdit: boolean }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (!r.ok) setError(r.error);
    });

  return (
    <div className="mt-6 space-y-4">
      {canEdit && editing === null && (
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} /> Add initiative
        </button>
      )}
      {editing === 'new' && <Editor initial={EMPTY} id={null} onDone={() => setEditing(null)} />}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {rows.length === 0 && editing !== 'new' && (
        <div className="card p-8 text-center text-sm text-muted">
          <HeartHandshake className="mx-auto mb-2 text-brand" size={30} />
          No initiatives yet. Add one, for example “Solar Water Well”.
        </div>
      )}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {rows.map((w, i) =>
          editing === w.id ? (
            <li key={w.id} className="sm:col-span-2 lg:col-span-3">
              <Editor initial={w} id={w.id} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={w.id} className={`card overflow-hidden ${w.visible ? '' : 'opacity-60'}`}>
              <div className="aspect-[2/1] bg-paper">
                {w.imageKey ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imgUrl(w.imageKey)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full place-items-center text-brand">
                    <HeartHandshake size={30} />
                  </div>
                )}
              </div>
              <div className="p-4">
                <p className="font-semibold">{w.title}</p>
                <p className="line-clamp-2 text-xs text-muted">{w.summary || 'No short description.'}</p>
                {!w.visible && <p className="mt-1 text-xs font-semibold text-amber-700">Hidden from students</p>}
                {canEdit && (
                  <div className="mt-3 flex gap-0.5">
                    <IconBtn label="Move up" onClick={() => run(() => moveInitiative(w.id, 'up'))} disabled={pending || i === 0}>
                      <ArrowUp size={14} />
                    </IconBtn>
                    <IconBtn label="Move down" onClick={() => run(() => moveInitiative(w.id, 'down'))} disabled={pending || i === rows.length - 1}>
                      <ArrowDown size={14} />
                    </IconBtn>
                    <IconBtn label={w.visible ? 'Hide from students' : 'Show to students'} onClick={() => run(() => setInitiativeVisible(w.id, !w.visible))} disabled={pending}>
                      {w.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                    </IconBtn>
                    <IconBtn label="Edit" onClick={() => setEditing(w.id)}>
                      <Pencil size={14} />
                    </IconBtn>
                    <IconBtn
                      label="Archive"
                      onClick={(e) => { const at = e.currentTarget; run(() => removeRow(at, { title: `Archive “${w.title}”?`, text: 'It is hidden, not deleted.', word: 'Archive' }, () => archiveInitiative(w.id))); }}
                      disabled={pending}
                    >
                      <Archive size={14} />
                    </IconBtn>
                  </div>
                )}
              </div>
            </li>
          )
        )}
      </ul>
    </div>
  );
}

function Editor({ initial, id, onDone }: { initial: typeof EMPTY; id: number | null; onDone: () => void }) {
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <div className="card grid gap-4 p-5 md:grid-cols-[280px_1fr]">
      <div>
        <span className="label">Picture</span>
        <ImageUpload value={v.imageKey} onChange={(k) => setV({ ...v, imageKey: k })} disabled={pending} />
      </div>
      <div className="space-y-3">
        <div>
          <label className="label">Title</label>
          <input className="input" value={v.title} onChange={set('title')} placeholder="Solar Water Well" />
        </div>
        <div>
          <label className="label">Short description (on the card)</label>
          <input className="input" value={v.summary} onChange={set('summary')} maxLength={300} />
        </div>
        <div>
          <label className="label">Details (on the page that opens)</label>
          <textarea className="input min-h-28" value={v.details} onChange={set('details')} maxLength={5000} />
        </div>
        <div>
          <label className="label">Link (optional, e.g. donation page)</label>
          <input className="input" value={v.linkUrl} onChange={set('linkUrl')} placeholder="https://…" />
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
                const r = await saveInitiative(id, v);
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

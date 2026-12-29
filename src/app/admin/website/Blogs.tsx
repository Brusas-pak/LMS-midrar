'use client';

import { removeRow } from '@/lib/removeRow';
import { useRef, useState, useTransition } from 'react';
import { BookOpenText, ExternalLink, Eye, EyeOff, ImagePlus, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { readBlog, saveBlog, setBlogDeleted, setBlogVisible, type BlogInput } from '@/app/actions/blog';
import type { ActionResult } from '@/app/actions/courses';
import { ImageUpload } from '@/components/ImageUpload';
import { IconBtn } from '@/components/tree';

export type BlogRow = { id: number; slug: string; title: string; category: string; date: string; visible: boolean; waiting: boolean };

/** Website > Blogs: write, edit, hide, delete and bring back the posts of /blog. */
export function Blogs({ rows, deleted, categories, today }: { rows: BlogRow[]; deleted: { id: number; title: string }[]; categories: string[]; today: string }) {
  const [editing, setEditing] = useState<{ id: number | null; v: BlogInput } | null>(null);
  const [find, setFind] = useState('');
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (!r.ok) setError(r.error);
    });
  const open = (id: number) =>
    start(async () => {
      setError('');
      const v = await readBlog(id);
      if (v) setEditing({ id, v });
      else setError('This blog is no longer there. Reload the page.');
    });

  if (editing) return <Editor key={editing.id ?? 'new'} id={editing.id} initial={editing.v} categories={categories} onDone={() => setEditing(null)} />;
  const words = find.trim().toLowerCase();
  const shown = rows.filter((r) => `${r.title} ${r.category}`.toLowerCase().includes(words));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" onClick={() => setEditing({ id: null, v: { title: '', category: '', author: '', excerpt: '', body: '', imageKey: null, date: today, visible: true } })}>
          <Plus size={16} /> Write a blog
        </button>
        <label className="relative min-w-52 flex-1 sm:max-w-sm">
          <span className="sr-only">Find a blog</span>
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input pl-9" placeholder="Find a blog…" value={find} onChange={(e) => setFind(e.target.value)} />
        </label>
        <span className="text-sm text-muted">{shown.length} {shown.length === 1 ? 'blog' : 'blogs'}</span>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {rows.length === 0 && (
        <div className="card p-8 text-center text-sm text-muted">
          <BookOpenText className="mx-auto mb-2 text-brand" size={30} />
          No blogs yet. Write the first one; the home page shows the newest three.
        </div>
      )}
      {shown.length > 0 && (
        <ul className="card divide-y divide-line">
          {shown.map((r) => (
            <li key={r.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 ${r.visible ? '' : 'opacity-60'}`}>
              <div className="min-w-0 flex-1 basis-60">
                <p dir="auto" className="truncate text-sm font-semibold">{r.title}</p>
                <p className="text-xs text-muted">{[r.category, r.date, !r.visible && 'Hidden', r.visible && r.waiting && 'Shows on its date'].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex items-center gap-0.5">
                {r.visible && !r.waiting && (
                  <a href={`/blog/${r.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${r.title}`} title="Open" className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-paper hover:text-ink"><ExternalLink size={14} /></a>
                )}
                <IconBtn label={r.visible ? 'Hide from the website' : 'Show on the website'} onClick={() => run(() => setBlogVisible(r.id, !r.visible))} disabled={pending}>
                  {r.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </IconBtn>
                <IconBtn label="Edit" onClick={() => open(r.id)} disabled={pending}><Pencil size={14} /></IconBtn>
                <button
                  type="button"
                  aria-label={`Delete ${r.title}`}
                  disabled={pending}
                  onClick={(e) => { const at = e.currentTarget; run(() => removeRow(at, { title: `Delete “${r.title}”?`, text: 'It leaves the website at once. You can bring it back under “Deleted blogs”.' }, () => setBlogDeleted(r.id, true))); }}
                  className="flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {deleted.length > 0 && (
        <details className="card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Deleted blogs ({deleted.length})</summary>
          <ul className="mt-3 divide-y divide-line">
            {deleted.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2">
                <p dir="auto" className="min-w-0 flex-1 truncate text-sm font-semibold">{d.title}</p>
                <button type="button" aria-label={`Restore ${d.title}`} className="btn-ghost shrink-0" disabled={pending} onClick={() => run(() => setBlogDeleted(d.id, false))}>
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

function Editor({ id, initial, categories, onDone }: { id: number | null; initial: BlogInput; categories: string[]; onDone: () => void }) {
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [picture, setPicture] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);
  const set = (patch: Partial<BlogInput>) => setV((old) => ({ ...old, ...patch }));
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);

  /** Puts a picture's mark on its own line where the cursor is. */
  const addPicture = (key: string | null) => {
    if (!key) return;
    const at = text.current?.selectionStart ?? v.body.length;
    set({ body: `${v.body.slice(0, at).trimEnd()}\n\n![](${key})\n\n${v.body.slice(at).trimStart()}`.trimStart() });
    setPicture(false);
  };

  return (
    <div className="card grid gap-5 p-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <div className="space-y-4">
        <div>
          <span className="label">Cover picture</span>
          <ImageUpload value={v.imageKey} onChange={(k) => set({ imageKey: k })} aspect="aspect-[16/9]" disabled={pending} />
        </div>
        <label className="block"><span className="label">Category</span>
          <input className="input" list="blog-categories" maxLength={60} value={v.category} onChange={(e) => set({ category: e.target.value })} placeholder="Islamic Guidance" />
          <datalist id="blog-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="block"><span className="label">Written by (optional)</span>
          <input className="input" maxLength={80} value={v.author} onChange={(e) => set({ author: e.target.value })} />
        </label>
        <label className="block"><span className="label">Date</span>
          <input type="date" className="input" value={v.date} onChange={(e) => set({ date: e.target.value })} />
          <span className="mt-1 block text-xs text-muted">With a later date it appears on that day by itself.</span>
        </label>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-4 w-4 accent-[#f48a33]" checked={v.visible} onChange={(e) => set({ visible: e.target.checked })} /> Show on the website
        </label>
      </div>
      <div className="min-w-0 space-y-4">
        <label className="block"><span className="label">Title</span>
          <input className="input" dir="auto" maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="block"><span className="label">A few words for the card</span>
          <textarea className="input min-h-16" dir="auto" maxLength={400} value={v.excerpt} onChange={(e) => set({ excerpt: e.target.value })} />
        </label>
        <div>
          <div className="mb-1 flex items-end justify-between gap-3">
            <label className="label mb-0" htmlFor="blog-text">Blog</label>
            <button type="button" className="btn-ghost text-xs" onClick={() => setPicture(!picture)}><ImagePlus size={14} /> Add a picture</button>
          </div>
          {picture && <div className="mb-3 max-w-xs"><ImageUpload value={null} onChange={addPicture} disabled={pending} /></div>}
          <textarea id="blog-text" ref={text} className="input min-h-[26rem] font-mono text-[13px] leading-relaxed" dir="auto" maxLength={120000} value={v.body} onChange={(e) => set({ body: e.target.value })} />
          <p className="mt-1.5 text-xs text-muted">
            Leave an empty line between paragraphs. Start a line with <b>##</b> for a heading, <b>###</b> for a small heading, <b>-</b> for a list or <b>&gt;</b> for a quote.
            Write <b>**bold**</b>, and a link as <b>[words](https://…)</b>.
          </p>
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError('');
                const r = await saveBlog(id, v);
                if (r.ok) onDone();
                else setError(r.error);
              })
            }
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn-ghost" onClick={() => (!dirty || confirm('Leave without saving your changes?')) && onDone()}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

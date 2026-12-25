'use client';

import { useState, useTransition } from 'react';
import { Archive, Plus, Star } from 'lucide-react';
import { archiveHomeItem, saveHomeItem } from '@/app/actions/homeContent';
import { HOME_KINDS, youtubeId, type HomeItem, type HomeKind } from '@/lib/homeContent';

const ADD = { faq: 'Add a question', review: 'Add a review', video: 'Add a video' } as const;
const blank = (sort: number): HomeItem => ({ id: 0, title: '', body: '', extra: '', rating: 5, sort, visible: true });

/** Admin list for one home-page section: each item is saved on its own; removing one archives it. */
export function HomeItems({ kind, initial }: { kind: HomeKind; initial: HomeItem[] }) {
  const [items, setItems] = useState<(HomeItem & { key: string })[]>(initial.map((i) => ({ ...i, key: `i${i.id}` })));
  const add = () => setItems([{ ...blank((items.at(-1)?.sort ?? 0) + 1), key: `n${Date.now()}` }, ...items]);

  return (
    <div className="max-w-3xl space-y-4">
      <button type="button" className="btn-primary" onClick={add}>
        <Plus size={16} /> {ADD[kind]}
      </button>
      {items.length === 0 && <p className="card p-5 text-sm text-muted">Nothing here yet. The home page hides this section until you add one.</p>}
      {items.map((it) => (
        <Row
          key={it.key}
          kind={kind}
          item={it}
          onSaved={(id) => setItems((list) => list.map((x) => (x.key === it.key ? { ...x, id } : x)))}
          onGone={() => setItems((list) => list.filter((x) => x.key !== it.key))}
        />
      ))}
    </div>
  );
}

function Row({ kind, item, onSaved, onGone }: { kind: HomeKind; item: HomeItem; onSaved: (id: number) => void; onGone: () => void }) {
  const spec = HOME_KINDS[kind];
  const [v, setV] = useState(item);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (patch: Partial<HomeItem>) => {
    setMsg(null);
    setV({ ...v, ...patch });
  };
  const vid = kind === 'video' ? youtubeId(v.extra) : null;

  return (
    <div className={`card space-y-3 p-5 ${v.visible ? '' : 'opacity-70'}`}>
      <div className="flex gap-4">
        {kind === 'video' && (
          <div className="aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-paper">
            {vid && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`https://i.ytimg.com/vi/${vid}/mqdefault.jpg`} alt="" className="h-full w-full object-cover" />
            )}
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-3">
          <label className="block text-sm font-semibold">
            {spec.title.label}
            <input className="input mt-1" value={v.title} maxLength={spec.title.max} onChange={(e) => set({ title: e.target.value })} />
          </label>
          {spec.extra && (
            <label className="block text-sm font-semibold">
              {spec.extra}
              <input
                className="input mt-1"
                value={v.extra}
                maxLength={200}
                placeholder={kind === 'video' ? 'https://www.youtube.com/watch?v=…' : 'Diploma Islamic Studies'}
                onChange={(e) => set({ extra: e.target.value })}
              />
            </label>
          )}
        </div>
      </div>
      {spec.body && (
        <label className="block text-sm font-semibold">
          {spec.body.label}
          <textarea className="input mt-1 min-h-24" value={v.body} maxLength={spec.body.max} onChange={(e) => set({ body: e.target.value })} />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {kind === 'review' && (
          <span className="flex items-center gap-1" role="radiogroup" aria-label="Stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={v.rating === n} aria-label={`${n} stars`} onClick={() => set({ rating: v.rating === n ? 0 : n })}>
                <Star size={18} className={n <= v.rating ? 'fill-brand text-brand' : 'text-line'} />
              </button>
            ))}
            <span className="ml-1 text-xs text-muted">{v.rating ? 'Tap the last star again for none' : 'No stars shown'}</span>
          </span>
        )}
        {v.video && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">Has a video</span>}
        <label className="flex items-center gap-2">
          Order
          <input className="input w-20" inputMode="numeric" value={String(v.sort)} onChange={(e) => set({ sort: Number(e.target.value.replace(/[^\d-]/g, '') || 0) })} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.visible} onChange={(e) => set({ visible: e.target.checked })} /> Show on the home page
        </label>
        <span className="ml-auto flex items-center gap-2">
          {v.id > 0 && (
            <button
              type="button"
              className="btn-ghost"
              disabled={pending}
              onClick={() => {
                if (!confirm('Take this off the website? It is kept in the archive.')) return;
                start(async () => {
                  const res = await archiveHomeItem(v.id);
                  if (res.ok) onGone();
                  else setMsg({ ok: false, text: res.error });
                });
              }}
            >
              <Archive size={15} /> Archive
            </button>
          )}
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await saveHomeItem(kind, v);
                if (res.ok) {
                  setV({ ...v, id: res.id ?? v.id });
                  onSaved(res.id ?? v.id);
                  setMsg({ ok: true, text: 'Saved.' });
                } else setMsg({ ok: false, text: res.error });
              })
            }
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
        </span>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
    </div>
  );
}

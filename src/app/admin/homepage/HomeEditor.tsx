'use client';

import { removeRow } from '@/lib/removeRow';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArrowDown, ArrowUp, Eye, EyeOff, Plus } from 'lucide-react';
import { addBanner, archiveBanner, moveBanner, setBannerVisible, updateBanner } from '@/app/actions/home';
import type { ActionResult } from '@/app/actions/courses';
import { ImageUpload, imgUrl } from '@/components/ImageUpload';
import { IconBtn } from '@/components/tree';

export type Banner = { id: number; key: string; title: string; link: string; visible: boolean };

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState('');
  const run = (fn: () => Promise<ActionResult>, ok?: string, after?: () => void) =>
    start(async () => {
      setMsg('');
      const r = await fn();
      if (r.ok) {
        if (ok) setMsg(ok);
        after?.();
        router.refresh();
      } else setMsg(r.error);
    });
  return { pending, msg, run };
}

export function HomeEditor({ banners }: { banners: Banner[] }) {
  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-bold tracking-tight">Banners</h2>
        <p className="mb-4 text-sm text-muted">Big pictures that slide at the top of the home page. Wide pictures work best (about 1920 × 700).</p>
        <ul className="space-y-3">
          {banners.map((b, i) => (
            <BannerRow key={b.id} b={b} first={i === 0} last={i === banners.length - 1} />
          ))}
        </ul>
        <NewBanner />
      </section>
    </div>
  );
}

function BannerRow({ b, first, last }: { b: Banner; first: boolean; last: boolean }) {
  const [title, setTitle] = useState(b.title);
  const [link, setLink] = useState(b.link);
  const { pending, msg, run } = useRun();
  const changed = title !== b.title || link !== b.link;
  return (
    <li className={`flex flex-wrap items-start gap-4 rounded-xl border border-line p-3 ${b.visible ? '' : 'opacity-60'}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imgUrl(b.key)} alt="" className="aspect-[1920/796] w-56 shrink-0 rounded-lg object-cover" />
      <div className="min-w-48 flex-1 space-y-2">
        <input className="input py-1.5" placeholder="Title (for screen readers, optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="input py-1.5" placeholder="Link when clicked, e.g. /courses/12 or https://…" value={link} onChange={(e) => setLink(e.target.value)} />
        {changed && (
          <button type="button" className="btn-primary py-1.5" disabled={pending} onClick={() => run(() => updateBanner(b.id, title, link), 'Saved.')}>
            Save
          </button>
        )}
        {msg && <p className="text-xs text-muted">{msg}</p>}
      </div>
      <div className="flex gap-0.5">
        <IconBtn label="Move up" disabled={pending || first} onClick={() => run(() => moveBanner(b.id, 'up'))}><ArrowUp size={15} /></IconBtn>
        <IconBtn label="Move down" disabled={pending || last} onClick={() => run(() => moveBanner(b.id, 'down'))}><ArrowDown size={15} /></IconBtn>
        <IconBtn label={b.visible ? 'Hide from home page' : 'Show on home page'} disabled={pending} onClick={() => run(() => setBannerVisible(b.id, !b.visible))}>
          {b.visible ? <Eye size={15} /> : <EyeOff size={15} />}
        </IconBtn>
        <IconBtn
          label="Archive banner"
          disabled={pending}
          onClick={(e) => { const at = e.currentTarget; run(() => removeRow(at, { title: 'Archive this banner?', text: 'It leaves the home page. Nothing is deleted.', word: 'Archive' }, () => archiveBanner(b.id))); }}
        >
          <Archive size={15} />
        </IconBtn>
      </div>
    </li>
  );
}

function NewBanner() {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const { pending, msg, run } = useRun();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <Plus size={15} /> Add banner
      </button>
    );
  return (
    <div className="mt-4 space-y-2 rounded-xl border border-dashed border-line p-3">
      <ImageUpload value={key} onChange={setKey} aspect="aspect-[1920/796]" />
      <input className="input py-1.5" placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input className="input py-1.5" placeholder="Link when clicked (optional)" value={link} onChange={(e) => setLink(e.target.value)} />
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-primary py-1.5"
          disabled={pending || !key}
          onClick={() => key && run(() => addBanner(key, title, link), '', () => { setKey(null); setTitle(''); setLink(''); setOpen(false); })}
        >
          Add banner
        </button>
        <button type="button" className="btn-ghost py-1.5" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {msg && <p className="text-xs text-red-600">{msg}</p>}
    </div>
  );
}

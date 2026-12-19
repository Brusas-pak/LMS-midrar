'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ClipboardPaste, Copy, X } from 'lucide-react';
import { copyActivity, copySection } from '@/app/actions/arrange';

// Only the section's id and title sit in this browser's storage; the server checks everything on paste.
const KEY = 'lms.copiedSection';
type Clip = { id: number; title: string };

function readClip(key = KEY): Clip | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v && Number.isInteger(v.id) && typeof v.title === 'string' ? { id: v.id, title: v.title.slice(0, 150) } : null;
  } catch {
    return null;
  }
}

function useClip(key = KEY) {
  const [clip, setClip] = useState<Clip | null>(null);
  useEffect(() => {
    const load = () => setClip(readClip(key));
    const t = setTimeout(load, 0);
    window.addEventListener('storage', load);
    window.addEventListener('lms-clip', load);
    return () => {
      clearTimeout(t);
      window.removeEventListener('storage', load);
      window.removeEventListener('lms-clip', load);
    };
  }, [key]);
  return clip;
}

export function CopySectionButton({ id, title }: { id: number; title: string }) {
  const clip = useClip();
  const on = clip?.id === id;
  return (
    <button
      type="button"
      title={on ? 'Copied. Open any batch and press Paste.' : 'Copy this section with all its items'}
      onClick={() => {
        localStorage.setItem(KEY, JSON.stringify({ id, title }));
        window.dispatchEvent(new Event('lms-clip'));
      }}
      className={`rounded-lg p-1.5 hover:bg-paper ${on ? 'text-brand-dark' : 'text-muted hover:text-brand-dark'}`}
    >
      <Copy size={14} />
    </button>
  );
}

export function PasteSection({ subjectId }: { subjectId: number }) {
  const clip = useClip();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState('');
  if (!clip) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-brand/50 bg-brand/5 px-3 py-2 text-sm">
      <ClipboardPaste size={15} className="text-brand-dark" />
      <span className="min-w-0 flex-1 truncate">Copied: <b>{clip.title}</b></span>
      <button
        type="button"
        className="btn-primary py-1"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMsg('');
            const r = await copySection(clip.id, subjectId);
            if (!r.ok) return setMsg(r.error);
            setMsg(`Pasted ${r.copied} item${r.copied === 1 ? '' : 's'}${r.skipped ? `; ${r.skipped} live class${r.skipped === 1 ? '' : 'es'} left out (schedule new ones)` : ''}. Exams start hidden.`);
            router.refresh();
          })
        }
      >
        {pending ? 'Pasting…' : 'Paste here'}
      </button>
      <button
        type="button"
        title="Forget the copy"
        className="rounded-lg p-1 text-muted hover:bg-paper"
        onClick={() => {
          localStorage.removeItem(KEY);
          window.dispatchEvent(new Event('lms-clip'));
        }}
      >
        <X size={14} />
      </button>
      {msg && <p className="w-full text-xs text-muted">{msg}</p>}
    </div>
  );
}

// One copied item (file, link, exam), apart from the copied section.
const ITEM_KEY = 'lms.copiedItem';

export function CopyItemButton({ id, title }: { id: number; title: string }) {
  const clip = useClip(ITEM_KEY);
  const on = clip?.id === id;
  return (
    <button
      type="button"
      title={on ? 'Copied. Open any section and press Paste here.' : 'Copy this item'}
      aria-label="Copy this item"
      onClick={() => {
        localStorage.setItem(ITEM_KEY, JSON.stringify({ id, title }));
        window.dispatchEvent(new Event('lms-clip'));
      }}
      className={`rounded-lg p-1.5 hover:bg-paper ${on ? 'text-brand-dark' : 'text-muted hover:text-brand-dark'}`}
    >
      <Copy size={14} />
    </button>
  );
}

export function PasteItem({ sectionId }: { sectionId: number }) {
  const clip = useClip(ITEM_KEY);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState('');
  if (!clip) return null;
  return (
    <div className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-brand/50 bg-brand/5 px-3 py-2 text-sm">
      <ClipboardPaste size={15} className="text-brand-dark" />
      <span className="min-w-0 flex-1 truncate">Copied item: <b>{clip.title}</b></span>
      <button
        type="button"
        className="btn-primary py-1"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMsg('');
            const r = await copyActivity(clip.id, sectionId);
            if (!r.ok) return setMsg(r.error);
            setMsg('Pasted at the end of this section. An exam starts hidden.');
            router.refresh();
          })
        }
      >
        {pending ? 'Pasting…' : 'Paste here'}
      </button>
      <button
        type="button"
        title="Forget the copy"
        aria-label="Forget the copy"
        className="rounded-lg p-1 text-muted hover:bg-paper"
        onClick={() => {
          localStorage.removeItem(ITEM_KEY);
          window.dispatchEvent(new Event('lms-clip'));
        }}
      >
        <X size={14} />
      </button>
      {msg && <p className="w-full text-xs text-muted">{msg}</p>}
    </div>
  );
}

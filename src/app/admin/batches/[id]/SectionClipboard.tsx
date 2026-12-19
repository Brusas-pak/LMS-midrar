'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ClipboardPaste, Copy, X } from 'lucide-react';
import { copySection } from '@/app/actions/arrange';

// Only the section's id and title sit in this browser's storage; the server checks everything on paste.
const KEY = 'lms.copiedSection';
type Clip = { id: number; title: string };

function readClip(): Clip | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && Number.isInteger(v.id) && typeof v.title === 'string' ? { id: v.id, title: v.title.slice(0, 150) } : null;
  } catch {
    return null;
  }
}

function useClip() {
  const [clip, setClip] = useState<Clip | null>(null);
  useEffect(() => {
    const load = () => setClip(readClip());
    const t = setTimeout(load, 0);
    window.addEventListener('storage', load);
    window.addEventListener('lms-clip', load);
    return () => {
      clearTimeout(t);
      window.removeEventListener('storage', load);
      window.removeEventListener('lms-clip', load);
    };
  }, []);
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

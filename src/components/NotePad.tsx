'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CloudOff, LoaderCircle, TriangleAlert } from 'lucide-react';
import { NOTE_MAX, join, keepDraft, readDraft, sendDraft, setWriting, type Draft } from '@/lib/noteDraft';

type Status = 'loading' | 'ready' | 'saving' | 'saved' | 'offline' | 'gone';
const SAY: Record<Status, string> = {
  loading: 'Opening…', ready: 'Saves by itself', saving: 'Saving…', saved: 'Saved',
  offline: 'Kept on this device, saved when you are online', gone: 'Not saved: this course is closed to you. Copy your text.',
};

/**
 * The lined page a student writes on. Urdu and Arabic lines start from the right by themselves, English ones from the
 * left. It saves a moment after the last word, and keeps a copy on the device until the server has it.
 */
export function NotePad({ me, id, focus = false, className = '' }: { me: number; id: number; focus?: boolean; className?: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const draft = useRef<Draft | null>(null);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Status>('loading');
  const work = useRef<{ timer?: ReturnType<typeof setTimeout>; again?: () => void; busy: boolean; dirty: boolean; last: number }>({ busy: false, dirty: false, last: 0 });

  const save = useCallback(async (leaving = false) => {
    const w = work.current, d = draft.current;
    if (!d || !w.dirty || (w.busy && !leaving)) return;
    clearTimeout(w.timer);
    w.busy = true;
    w.last = Date.now();
    setStatus('saving');
    const sent = d.body;
    const r = await sendDraft(me, id, d, leaving);
    w.busy = false;
    const typed = draft.current!.body;
    if (r.state === 'saved') {
      // Words typed while it was being saved go on top of what the server has now.
      const merged = r.draft.body !== sent;
      const body = typed === sent ? r.draft.body : merged ? join(r.draft.body, { base: sent, body: typed, rev: 0 }) : typed;
      draft.current = { base: r.draft.body, body, rev: r.draft.rev };
      w.dirty = body !== r.draft.body;
      keepDraft(me, id, w.dirty ? draft.current : null);
      if (body !== typed) setText(body);
      setStatus(w.dirty ? 'saving' : 'saved');
      if (w.dirty) w.timer = setTimeout(() => w.again?.(), 2500);
      return;
    }
    setStatus(r.state === 'gone' ? 'gone' : 'offline');
    if (r.state !== 'gone') w.timer = setTimeout(() => w.again?.(), 15_000);
  }, [me, id]);
  useEffect(() => {
    const w = work.current;
    w.again = () => void save();
  }, [save]);

  // Opening: the server's text, with anything this device still holds.
  useEffect(() => {
    let off = false, retry: ReturnType<typeof setTimeout> | undefined;
    const w = work.current;
    setWriting(id);
    const show = (d: Draft, dirty: boolean) => {
      const first = !draft.current;
      draft.current = d;
      w.dirty = dirty;
      setText(d.body);
      if (focus && first) setTimeout(() => {
        const el = area.current;
        el?.focus({ preventScroll: true });
        el?.setSelectionRange(el.value.length, el.value.length);
      }, 60);
    };
    const load = async () => {
      const mine = readDraft(me, id);
      try {
        const r = await fetch(`/api/live/${id}/notes`, { cache: 'no-store' });
        if (off) return;
        if (r.status === 404 || r.status === 401 || r.status === 403) {
          if (mine) show(mine, true);
          return setStatus('gone');
        }
        const a = await r.json();
        if (off) return;
        if (!a?.ok || a.me !== me) throw new Error('later');
        // Typed while there was no answer yet: that text wins over the first copy.
        const kept = draft.current && w.dirty ? draft.current : mine;
        const body = kept ? (kept.rev === a.rev ? kept.body : join(a.body, kept)) : a.body;
        show({ base: a.body, body, rev: a.rev }, body !== a.body);
        setStatus('ready');
        if (body !== a.body) w.again?.();
        else keepDraft(me, id, null);
      } catch {
        if (off) return;
        // No internet: write on; the two texts are put together later.
        if (!draft.current) show(mine ?? { base: '', body: '', rev: 0 }, !!mine);
        setStatus('offline');
        retry = setTimeout(load, 10_000);
      }
    };
    load();
    const out = () => document.visibilityState === 'hidden' && void save(true);
    const online = () => w.again?.();
    document.addEventListener('visibilitychange', out);
    window.addEventListener('pagehide', out);
    window.addEventListener('online', online);
    return () => {
      off = true;
      clearTimeout(retry);
      clearTimeout(w.timer);
      setWriting(0);
      void save(true);
      document.removeEventListener('visibilitychange', out);
      window.removeEventListener('pagehide', out);
      window.removeEventListener('online', online);
    };
  }, [me, id, focus, save]);

  const type = (body: string) => {
    const w = work.current;
    setText(body);
    draft.current = { ...(draft.current ?? { base: '', rev: 0 }), body };
    w.dirty = true;
    keepDraft(me, id, draft.current);
    if (status === 'gone') return;
    if (status !== 'offline') setStatus('saving');
    clearTimeout(w.timer);
    // A pause of a second, but never more than one save in four seconds.
    w.timer = setTimeout(() => w.again?.(), Math.max(1000, w.last + 4000 - Date.now()));
  };

  const Icon = status === 'offline' ? CloudOff : status === 'gone' ? TriangleAlert : status === 'saved' || status === 'ready' ? Check : LoaderCircle;
  return (
    <div className={`note-pad ${className}`}>
      <textarea
        ref={area}
        dir="auto"
        value={text}
        readOnly={status === 'loading'}
        maxLength={NOTE_MAX}
        onChange={(e) => type(e.target.value)}
        aria-label="Your notes"
        placeholder={status === 'loading' ? '' : 'Write your notes here, in any language…'}
        spellCheck={false}
      />
      <p className="note-say" data-state={status} role="status">
        <Icon size={14} className={status === 'loading' || status === 'saving' ? 'animate-spin' : ''} /> {SAY[status]}
        {text.length > NOTE_MAX - 1000 && <span className="ml-auto tabular-nums">{NOTE_MAX - text.length} letters left</span>}
      </p>
    </div>
  );
}

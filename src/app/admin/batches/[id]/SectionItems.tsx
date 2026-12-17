'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArrowDown, ArrowUp, Check, ClipboardCheck, Download, Eye, EyeOff, Link2, Pencil, Upload, Video, X } from 'lucide-react';
import { createExam } from '@/app/actions/exams';
import { addLink, archiveActivity, moveActivity, renameActivity, scheduleLiveClass, setActivityFlag } from '@/app/actions/content';
import type { ActionResult } from '@/app/actions/courses';
import { IconBtn } from '@/components/tree';
import { KindIcon, KIND_LABEL, formatSize } from '@/components/kinds';

export type Item = {
  id: number;
  kind: string;
  title: string;
  size: number | null;
  url: string | null;
  visible: boolean;
  allowDownload: boolean;
  live?: { when: string; minutes: number; attended: number; batchId: number };
};

export function SectionItems({
  sectionId,
  items,
  canEdit,
  zoomReady,
}: {
  sectionId: number;
  items: Item[];
  canEdit: boolean;
  zoomReady: boolean;
}) {
  return (
    <div className="border-t border-line">
      {items.length === 0 && <p className="px-4 py-3 text-xs text-muted">No content yet.</p>}
      <ul className="divide-y divide-line">
        {items.map((it, i) => (
          <Row key={it.id} item={it} canEdit={canEdit} first={i === 0} last={i === items.length - 1} />
        ))}
      </ul>
      {canEdit && <AddBar sectionId={sectionId} zoomReady={zoomReady} />}
    </div>
  );
}

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const run = (fn: () => Promise<ActionResult>, ok?: () => void) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (r.ok) ok?.();
      else setError(r.error);
    });
  return { pending, error, run };
}

function Row({ item, canEdit, first, last }: { item: Item; canEdit: boolean; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const { pending, error, run } = useRun();
  const href = item.kind === 'link' ? item.url! : item.kind === 'live' ? `/api/live/${item.id}/start` : item.kind === 'exam' ? `/admin/exams/${item.id}` : `/api/files/${item.id}`;

  return (
    <li className={`group px-4 py-2.5 ${item.visible ? '' : 'bg-paper/60'}`}>
      <div className="flex items-center gap-3">
        <KindIcon kind={item.kind} />
        {editing ? (
          <div className="flex flex-1 items-center gap-1">
            <input
              autoFocus
              className="input py-1"
              value={title}
              disabled={pending}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') run(() => renameActivity(item.id, title), () => setEditing(false));
                if (e.key === 'Escape') setEditing(false);
              }}
            />
            <IconBtn label="Save" onClick={() => run(() => renameActivity(item.id, title), () => setEditing(false))}>
              <Check size={15} />
            </IconBtn>
            <IconBtn label="Cancel" onClick={() => { setTitle(item.title); setEditing(false); }}>
              <X size={15} />
            </IconBtn>
          </div>
        ) : (
          <a href={href} target={item.kind === 'exam' ? undefined : '_blank'} rel="noopener noreferrer" className="min-w-0 flex-1 hover:text-brand-dark">
            <span className="block truncate text-sm font-medium">{item.title}</span>
            <span className="text-xs text-muted">
              {KIND_LABEL[item.kind]}
              {item.live && ` · ${item.live.when} · ${item.live.minutes} min · ${item.live.attended} joined · click to start in Zoom`}
              {item.size ? ` · ${formatSize(item.size)}` : ''}
              {!item.visible && ' · hidden from students'}
              {item.kind === 'exam' && ' · open to add questions, times and see results'}
              {item.allowDownload && item.kind !== 'link' && item.kind !== 'live' && item.kind !== 'exam' && ' · download on'}
            </span>
          </a>
        )}
        {canEdit && !editing && (
          <span className="flex shrink-0 gap-0.5 transition [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100">
            <IconBtn label="Move up" onClick={() => run(() => moveActivity(item.id, 'up'))} disabled={pending || first}>
              <ArrowUp size={14} />
            </IconBtn>
            <IconBtn label="Move down" onClick={() => run(() => moveActivity(item.id, 'down'))} disabled={pending || last}>
              <ArrowDown size={14} />
            </IconBtn>
            <IconBtn
              label={item.visible ? 'Hide from students' : 'Show to students'}
              onClick={() => run(() => setActivityFlag(item.id, 'visible', !item.visible))}
              disabled={pending}
            >
              {item.visible ? <Eye size={14} /> : <EyeOff size={14} />}
            </IconBtn>
            {item.live && (
              <a
                href={`/learn/${item.live.batchId}/live/${item.id}`}
                title="Open the class inside the site"
                className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-brand-dark"
              >
                <Video size={14} />
              </a>
            )}
            {item.kind !== 'link' && item.kind !== 'live' && item.kind !== 'exam' && (
              <IconBtn
                label={item.allowDownload ? 'Stop downloads' : 'Allow downloads'}
                onClick={() => run(() => setActivityFlag(item.id, 'allow_download', !item.allowDownload))}
                disabled={pending}
              >
                <Download size={14} className={item.allowDownload ? 'text-brand-dark' : ''} />
              </IconBtn>
            )}
            <IconBtn label="Rename item" onClick={() => setEditing(true)}>
              <Pencil size={14} />
            </IconBtn>
            <IconBtn
              label="Archive item"
              onClick={() => {
                if (confirm(`Archive "${item.title}"? It will be hidden, not deleted.`)) run(() => archiveActivity(item.id));
              }}
              disabled={pending}
            >
              <Archive size={14} />
            </IconBtn>
          </span>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </li>
  );
}

type Upload = { name: string; percent: number; error?: string };

function AddBar({ sectionId, zoomReady }: { sectionId: number; zoomReady: boolean }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [liveOpen, setLiveOpen] = useState(false);
  const [liveTitle, setLiveTitle] = useState('');
  const [liveWhen, setLiveWhen] = useState('');
  const [liveMin, setLiveMin] = useState('60');
  const [examOpen, setExamOpen] = useState(false);
  const [exam, setExam] = useState({ title: '', opens: '', closes: '', minutes: '30' });
  const { pending, error, run } = useRun();

  const uploadOne = (file: File, index: number) =>
    new Promise<void>((resolve) => {
      const set = (patch: Partial<Upload>) =>
        setUploads((u) => u.map((x, i) => (i === index ? { ...x, ...patch } : x)));
      const xhr = new XMLHttpRequest();
      const q = new URLSearchParams({ section: String(sectionId), name: file.name });
      xhr.open('PUT', `/api/upload?${q}`);
      xhr.upload.onprogress = (e) => e.lengthComputable && set({ percent: Math.round((e.loaded / e.total) * 100) });
      xhr.onload = () => {
        let msg = '';
        try {
          const r = JSON.parse(xhr.responseText);
          if (!r.ok) msg = r.error || 'Upload failed.';
        } catch {
          msg = 'Upload failed.';
        }
        set(msg ? { error: msg } : { percent: 100 });
        resolve();
      };
      xhr.onerror = () => {
        set({ error: 'Connection lost. Try again.' });
        resolve();
      };
      xhr.send(file);
    });

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files);
    const startAt = uploads.length;
    setUploads((u) => [...u, ...list.map((f) => ({ name: f.name, percent: 0 }))]);
    for (let i = 0; i < list.length; i++) await uploadOne(list[i], startAt + i); // one at a time
    if (fileRef.current) fileRef.current.value = '';
    router.refresh();
    setUploads((u) => u.filter((x) => x.error)); // keep only failed ones on screen
  };

  return (
    <div className="border-t border-dashed border-line px-4 py-3">
      {uploads.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {uploads.map((u, i) => (
            <li key={i} className="text-xs">
              <div className="flex justify-between gap-2">
                <span className="truncate">{u.name}</span>
                <span className={u.error ? 'text-red-600' : 'text-muted'}>{u.error ?? `${u.percent}%`}</span>
              </div>
              {!u.error && (
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper">
                  <div className="h-full bg-brand transition-all" style={{ width: `${u.percent}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {examOpen ? (
        <div className="space-y-2">
          <input className="input py-1.5" placeholder="Exam title, e.g. Hadith-III midterm" value={exam.title} onChange={(e) => setExam({ ...exam, title: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            <label className="text-xs text-muted">
              Opens (Pakistan)
              <input type="datetime-local" className="input py-1.5" value={exam.opens} onChange={(e) => setExam({ ...exam, opens: e.target.value })} />
            </label>
            <label className="text-xs text-muted">
              Closes
              <input type="datetime-local" className="input py-1.5" value={exam.closes} onChange={(e) => setExam({ ...exam, closes: e.target.value })} />
            </label>
            <label className="text-xs text-muted">
              Minutes
              <input type="number" min={1} max={600} className="input w-24 py-1.5" value={exam.minutes} onChange={(e) => setExam({ ...exam, minutes: e.target.value })} />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary py-1.5"
              disabled={pending}
              onClick={() =>
                run(
                  async () => {
                    const r = await createExam(sectionId, exam.title, {
                      opens: exam.opens, closes: exam.closes, durationMin: Number(exam.minutes), passPercent: 50, maxAttempts: 1, showAnswers: false, shuffle: true,
                    });
                    if (r.ok && r.id) router.push(`/admin/exams/${r.id}`);
                    return r;
                  },
                  () => setExamOpen(false)
                )
              }
            >
              Create exam
            </button>
            <button type="button" className="btn-ghost py-1.5" onClick={() => setExamOpen(false)}>
              Cancel
            </button>
          </div>
          <p className="text-xs text-muted">It stays hidden from students until you add questions and press the eye button.</p>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      ) : liveOpen ? (
        <div className="space-y-2">
          <input className="input py-1.5" placeholder="Class title, e.g. Lecture 5" value={liveTitle} onChange={(e) => setLiveTitle(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <label className="text-xs text-muted">
              Date and time (Pakistan)
              <input type="datetime-local" className="input py-1.5" value={liveWhen} onChange={(e) => setLiveWhen(e.target.value)} />
            </label>
            <label className="text-xs text-muted">
              Length (minutes)
              <input type="number" min={10} max={600} className="input w-28 py-1.5" value={liveMin} onChange={(e) => setLiveMin(e.target.value)} />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary py-1.5"
              disabled={pending}
              onClick={() =>
                run(() => scheduleLiveClass(sectionId, liveTitle, liveWhen, Number(liveMin)), () => {
                  setLiveTitle('');
                  setLiveWhen('');
                  setLiveOpen(false);
                })
              }
            >
              {pending ? 'Creating in Zoom…' : 'Schedule class'}
            </button>
            <button type="button" className="btn-ghost py-1.5" onClick={() => setLiveOpen(false)}>
              Cancel
            </button>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      ) : linkOpen ? (
        <div className="space-y-2">
          <input className="input py-1.5" placeholder="Link title" value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} />
          <input className="input py-1.5" placeholder="https://…" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary py-1.5"
              disabled={pending}
              onClick={() =>
                run(() => addLink(sectionId, linkTitle, linkUrl), () => {
                  setLinkTitle('');
                  setLinkUrl('');
                  setLinkOpen(false);
                })
              }
            >
              Add link
            </button>
            <button type="button" className="btn-ghost py-1.5" onClick={() => setLinkOpen(false)}>
              Cancel
            </button>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      ) : (
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex cursor-pointer items-center gap-1 text-muted hover:text-brand-dark">
            <Upload size={15} /> Upload files
            <input
              ref={fileRef}
              type="file"
              multiple
              className="sr-only"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mp3,.m4a,.docx,.pptx,.xlsx"
              onChange={(e) => onFiles(e.target.files)}
            />
          </label>
          <button type="button" onClick={() => setLinkOpen(true)} className="flex items-center gap-1 text-muted hover:text-brand-dark">
            <Link2 size={15} /> Add link
          </button>
          {zoomReady && (
            <button type="button" onClick={() => setLiveOpen(true)} className="flex items-center gap-1 text-muted hover:text-brand-dark">
              <Video size={15} /> Live class
            </button>
          )}
          <button type="button" onClick={() => setExamOpen(true)} className="flex items-center gap-1 text-muted hover:text-brand-dark">
            <ClipboardCheck size={15} /> Exam
          </button>
          <span className="text-xs text-muted">PDF, images, video, audio, Word/PowerPoint/Excel · up to 1 GB</span>
        </div>
      )}
    </div>
  );
}

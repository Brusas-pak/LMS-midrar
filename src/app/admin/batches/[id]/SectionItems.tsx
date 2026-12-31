'use client';

import { IdChip } from '@/components/IdChip';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { READ_KINDS } from '@/lib/readable';
import { Trash2, ArrowDown, ArrowUp, ClipboardCheck, Eye, EyeOff, Link2, Pencil, Upload, Video, X } from 'lucide-react';
import { createExam } from '@/app/actions/exams';
import { addLink, archiveActivity, moveActivity, scheduleLiveClass, setActivityFlag, updateItem, updateLiveClass } from '@/app/actions/content';
import type { ActionResult } from '@/app/actions/courses';
import { IconBtn } from '@/components/tree';
import { Sortable } from '@/components/Sortable';
import { KindIcon, KIND_LABEL, formatSize } from '@/components/kinds';
import { removeRow } from '@/lib/removeRow';
import { ClassDialog, type ZoomChoice } from './ClassDialog';
import { ExamDialog, FileDialog, LinkDialog, UploadDialog, type NewFile } from './ItemDialogs';
import { CopyItemButton, PasteItem } from './SectionClipboard';

export type Item = {
  id: number;
  kind: string;
  title: string;
  size: number | null;
  url: string | null;
  visible: boolean;
  allowDownload: boolean;
  demo: boolean;
  /** this teacher added it, so they may change it */
  mine?: boolean;
  /** the teacher who added it, for the office */
  by?: string;
  live?: { when: string; local: string; lead: number; minutes: number; attended: number; batchId: number };
};

export type { ZoomChoice };

export function SectionItems({
  sectionId,
  items,
  canEdit,
  zoomReady,
  zoomAccounts = [],
  recDefault = false,
  manageLive = false,
  teacher = false,
}: {
  sectionId: number;
  items: Item[];
  canEdit: boolean;
  zoomReady: boolean;
  zoomAccounts?: ZoomChoice[];
  recDefault?: boolean;
  /** Admin outside edit mode: live classes still get Edit and Delete. */
  manageLive?: boolean;
  /** A teacher, in a folder the office opened: adds files and links, and changes their own. */
  teacher?: boolean;
}) {
  return (
    <div className="border-t border-line">
      {items.length === 0 && <p className="px-4 py-3 text-xs text-muted">No content yet.</p>}
      <Sortable kind="activity" parentId={sectionId} ids={items.map((it) => it.id)} disabled={!canEdit && !manageLive} className="divide-y divide-line [&>div]:rounded-none">
        {items.map((it, i) => (
          <Row key={it.id} item={it} canEdit={canEdit} mine={teacher && !!it.mine} manageLive={manageLive} first={i === 0} last={i === items.length - 1} />
        ))}
      </Sortable>
      {canEdit && <PasteItem sectionId={sectionId} />}
      {canEdit && <AddBar sectionId={sectionId} zoomReady={zoomReady} zoomAccounts={zoomAccounts} recDefault={recDefault} />}
      {teacher && <AddBar sectionId={sectionId} office={false} zoomReady={false} zoomAccounts={[]} recDefault={false} />}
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
  return { pending, error, setError, run };
}

function Row({ item, canEdit, mine = false, manageLive = false, first, last }: { item: Item; canEdit: boolean; mine?: boolean; manageLive?: boolean; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const { pending, error, setError, run } = useRun();
  const edit = () => {
    setError('');
    setEditing(true);
  };
  const close = () => {
    setEditing(false);
    setError('');
  };
  const saved = () => {
    setEditing(false);
    router.refresh();
  };
  const remove = (at: Element) =>
    run(
      () =>
        removeRow(
          at,
          {
            title: `Delete “${item.title}”?`,
            text: item.live
              ? 'The meeting is deleted in Zoom too, and the link stops working. The record stays in the archive.'
              : 'Students will not see it any more. A copy stays in the archive.',
          },
          () => archiveActivity(item.id)
        ),
      () => router.refresh()
    );
  const { id: batchId } = useParams<{ id: string }>();
  const href = item.kind === 'link' ? item.url! : item.kind === 'live' && item.live ? `/admin/batches/${item.live.batchId}/live/${item.id}` : item.kind === 'exam' ? `/admin/exams/${item.id}` : READ_KINDS.includes(item.kind) ? `/admin/batches/${batchId}/file/${item.id}` : `/api/files/${item.id}`;
  // Our own pages open inside the portal: a class that is on stays on. Other sites and files get their own tab.
  const inside = item.kind === 'exam' || item.kind === 'live' || READ_KINDS.includes(item.kind);
  const Open = inside ? Link : 'a';

  return (
    <div id={`c-${item.id}`} className={`open-row group scroll-mt-24 px-4 py-2.5 target:bg-brand/10 ${item.visible ? '' : 'bg-paper/60'}`}>
      <div className="lesson-row flex items-center gap-3">
        <KindIcon kind={item.kind} />
        <Open href={href} {...(inside ? {} : { target: '_blank', rel: 'noopener noreferrer' })} className="min-w-0 flex-1 hover:text-brand-dark">
          <span className="block truncate text-sm font-medium">{item.title}</span>
          <span className="text-xs text-muted">
            {KIND_LABEL[item.kind]}
            {item.live && ` · ${item.live.when} · ${item.live.attended} joined`}
            {item.size ? ` · ${formatSize(item.size)}` : ''}
            {!item.visible && ' · hidden from students'}
            {item.kind === 'exam' && ' · open to add questions, times and see results'}
            {item.allowDownload && item.kind !== 'link' && item.kind !== 'live' && item.kind !== 'exam' && ' · download on'}
            {item.demo && ' · free demo'}
            {item.by && ` · added by ${item.by}`}
          </span>
        </Open>
        {!canEdit && manageLive && item.live && (
          <span className="flex shrink-0 items-center gap-0.5">
            <IconBtn label="Edit class" onClick={edit} disabled={pending}>
              <Pencil size={14} />
            </IconBtn>
            <IconBtn label="Delete class (also in Zoom)" onClick={(e) => remove(e.currentTarget)} disabled={pending}>
              <Trash2 size={14} />
            </IconBtn>
          </span>
        )}
        {!canEdit && mine && (
          <span className="own-acts flex shrink-0 items-center gap-0.5">
            <IconBtn label={item.visible ? 'Hide from students' : 'Show to students'} onClick={() => run(() => setActivityFlag(item.id, 'visible', !item.visible), () => router.refresh())} disabled={pending}>
              {item.visible ? <Eye size={14} /> : <EyeOff size={14} />}
            </IconBtn>
            <IconBtn label="Edit" onClick={edit} disabled={pending}><Pencil size={14} /></IconBtn>
            <IconBtn label="Delete item" onClick={(e) => remove(e.currentTarget)} disabled={pending}><Trash2 size={14} /></IconBtn>
          </span>
        )}
        {canEdit && (
          <span className="lesson-acts flex shrink-0 items-center gap-0.5 transition [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100">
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
            {!item.live && <CopyItemButton id={item.id} title={item.title} />}
            <IconBtn label={item.live ? 'Edit class' : 'Edit'} onClick={edit}>
              <Pencil size={14} />
            </IconBtn>
            <IconBtn
              label={item.kind === 'live' ? 'Delete class (also in Zoom)' : 'Delete item'}
              onClick={(e) => remove(e.currentTarget)}
              disabled={pending}
            >
              <Trash2 size={14} />
            </IconBtn>
          </span>
        )}
        {/* Always last, so the IDs stand in one column whatever buttons a row has. */}
        <IdChip code={`C-${item.id}`} />
      </div>
      {editing &&
        (item.live ? (
          <ClassDialog
            start={{ title: item.title, when: item.live.local, minutes: item.live.minutes }}
            lead={item.live.lead}
            pending={pending}
            error={error}
            onSave={(c) => run(() => updateLiveClass(item.id, c.title, c.when, c.minutes), saved)}
            onClose={close}
          />
        ) : item.kind === 'link' ? (
          <LinkDialog start={{ title: item.title, url: item.url ?? '', visible: item.visible }} pending={pending} error={error} onSave={(v) => run(() => updateItem(item.id, v), saved)} onClose={close} />
        ) : (
          <FileDialog
            office={canEdit}
            kind={item.kind}
            size={item.size}
            start={{ title: item.title, visible: item.visible, demo: item.demo, download: item.allowDownload }}
            pending={pending}
            error={error}
            onSave={(v) => run(() => updateItem(item.id, v), saved)}
            onClose={close}
          />
        ))}
      {error && !editing && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

type Upload = { key: string; name: string; percent: number; error?: string };

function AddBar({ sectionId, office = true, zoomReady, zoomAccounts, recDefault }: { sectionId: number; office?: boolean; zoomReady: boolean; zoomAccounts: ZoomChoice[]; recDefault: boolean }) {
  const router = useRouter();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [open, setOpen] = useState<'live' | 'link' | 'exam' | null>(null);
  /** Files dropped on the tile, or none: the upload window is open. */
  const [picking, setPicking] = useState<File[] | null>(null);
  const [drag, setDrag] = useState(false);
  const { pending, error, setError, run } = useRun();

  const uploadOne = (f: NewFile, key: string) =>
    new Promise<void>((resolve) => {
      const set = (patch: Partial<Upload>) =>
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...patch } : x)));
      const xhr = new XMLHttpRequest();
      const q = new URLSearchParams({ section: String(sectionId), name: f.file.name, title: f.title, demo: f.demo ? '1' : '0', download: f.download ? '1' : '0' });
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
      xhr.send(f.file);
    });

  const upload = async (files: NewFile[]) => {
    setPicking(null);
    const list = files.map((f) => ({ f, key: crypto.randomUUID() }));
    setUploads((u) => [...u.filter((x) => !x.error), ...list.map(({ f, key }) => ({ key, name: f.title, percent: 0 }))]);
    for (const x of list) await uploadOne(x.f, x.key); // one at a time
    router.refresh();
    const mine = new Set(list.map((x) => x.key));
    setUploads((u) => u.filter((x) => x.error || !mine.has(x.key))); // failed ones stay on the screen
  };
  const close = () => {
    setOpen(null);
    setError('');
  };
  const done = () => {
    setOpen(null);
    router.refresh();
  };

  return (
    <div className="border-t border-dashed border-line px-4 py-3">
      {uploads.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {uploads.map((u) => (
            <li key={u.key} className="text-xs">
              <div className="flex justify-between gap-2">
                <span className="truncate">{u.name}</span>
                <span className={u.error ? 'text-red-600' : 'text-muted'}>
                  {u.error ?? (u.percent < 100 ? `${u.percent}%` : 'Saving…')}
                  {u.error && <button type="button" aria-label={`Clear ${u.name}`} className="ml-2 align-middle" onClick={() => setUploads((l) => l.filter((x) => x.key !== u.key))}><X size={14} /></button>}
                </span>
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

      {open === 'live' && (
        <ClassDialog
          accounts={zoomAccounts}
          start={{ record: recDefault }}
          pending={pending}
          error={error}
          onSave={(c) => run(() => scheduleLiveClass(sectionId, c.title, c.when, c.minutes, { account: c.account, record: c.record }), done)}
          onClose={close}
        />
      )}
      {picking && <UploadDialog first={picking} office={office} onUpload={upload} onClose={() => setPicking(null)} />}
      {open === 'link' && <LinkDialog pending={pending} error={error} onSave={(l) => run(() => addLink(sectionId, l.title, l.url ?? ''), done)} onClose={close} />}
      {open === 'exam' && (
        <ExamDialog
          pending={pending}
          error={error}
          onSave={(x) =>
            run(async () => {
              const r = await createExam(sectionId, x.title, { opens: x.opens, closes: x.closes, durationMin: x.minutes, passPercent: 50, maxAttempts: 1, showAnswers: false, shuffle: true });
              if (r.ok && r.id) router.push(`/admin/exams/${r.id}`);
              return r;
            }, () => setOpen(null))
          }
          onClose={close}
        />
      )}
      <div
        className={`grid grid-cols-2 gap-2.5 ${!office ? 'max-w-md' : zoomReady ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (e.dataTransfer.files.length) setPicking(Array.from(e.dataTransfer.files));
        }}
      >
        {zoomReady && (
          <button type="button" onClick={() => setOpen('live')} className="add-tile">
            <ArtLive />
            <span className="add-tile-label"><Video size={14} /> Live class</span>
            <span className="add-tile-hint">Zoom, inside the portal</span>
          </button>
        )}
        <button type="button" onClick={() => setPicking([])} className={`add-tile ${drag ? 'add-tile-on' : ''}`} title="PDF, images, video, audio, Word / PowerPoint / Excel">
          <ArtFiles />
          <span className="add-tile-label"><Upload size={14} /> {drag ? 'Drop here' : 'Upload'}</span>
          <span className="add-tile-hint">or drag files here</span>
        </button>
        <button type="button" onClick={() => setOpen('link')} className="add-tile">
          <ArtLink />
          <span className="add-tile-label"><Link2 size={14} /> Link</span>
          <span className="add-tile-hint">YouTube, Drive, website</span>
        </button>
        {office && <button type="button" onClick={() => setOpen('exam')} className="add-tile">
          <ArtExam />
          <span className="add-tile-label"><ClipboardCheck size={14} /> Exam</span>
          <span className="add-tile-hint">Timed, marked for you</span>
        </button>}
      </div>
    </div>
  );
}

/* Small flat drawings for the add tiles: shapes of the real thing (files, a browser, a call, a paper), no text. */
function ArtFiles() {
  return (
    <svg viewBox="0 0 88 52" className="add-tile-art" aria-hidden>
      <rect x="10" y="10" width="26" height="34" rx="4" className="fill-paper stroke-line" transform="rotate(-8 23 27)" />
      <rect x="31" y="6" width="26" height="34" rx="4" className="fill-surface stroke-line" />
      <rect x="35" y="27" width="14" height="7" rx="2" fill="#e5484d" />
      <path d="M36 13h16M36 18h12" className="stroke-line" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="53" y="12" width="26" height="34" rx="4" className="fill-surface stroke-line" transform="rotate(8 66 29)" />
      <path d="M62 25l9 5-9 5z" fill="#f48a33" transform="rotate(8 66 29)" />
    </svg>
  );
}
function ArtLink() {
  return (
    <svg viewBox="0 0 88 52" className="add-tile-art" aria-hidden>
      <rect x="12" y="8" width="64" height="38" rx="5" className="fill-surface stroke-line" />
      <path d="M12 17h64" className="stroke-line" />
      <circle cx="18" cy="12.5" r="1.6" fill="#e5484d" /><circle cx="23" cy="12.5" r="1.6" fill="#f5b83d" /><circle cx="28" cy="12.5" r="1.6" fill="#30a46c" />
      <rect x="34" y="10.5" width="36" height="4" rx="2" className="fill-paper" />
      <g fill="none" stroke="#f48a33" strokeWidth="3" strokeLinecap="round">
        <path d="M40 34l-3 3a5 5 0 01-7-7l5-5a5 5 0 017 0" />
        <path d="M48 26l3-3a5 5 0 017 7l-5 5a5 5 0 01-7 0" />
      </g>
    </svg>
  );
}
function ArtLive() {
  return (
    <svg viewBox="0 0 88 52" className="add-tile-art" aria-hidden>
      <rect x="10" y="7" width="68" height="40" rx="5" className="fill-night" />
      <rect x="14" y="11" width="29" height="16" rx="3" fill="#3a4256" /><rect x="45" y="11" width="29" height="16" rx="3" fill="#3a4256" />
      <rect x="14" y="29" width="29" height="14" rx="3" fill="#3a4256" /><rect x="45" y="29" width="29" height="14" rx="3" fill="#3a4256" />
      <circle cx="28.5" cy="17" r="3" fill="#9aa3b5" /><path d="M22 26a6.5 5 0 0113 0z" fill="#9aa3b5" />
      <circle cx="59.5" cy="17" r="3" fill="#f48a33" /><path d="M53 26a6.5 5 0 0113 0z" fill="#f48a33" />
      <rect x="15" y="4" width="17" height="7" rx="3.5" fill="#e5484d" /><circle cx="19" cy="7.5" r="1.4" fill="#fff" className="live-dot" />
    </svg>
  );
}
function ArtExam() {
  return (
    <svg viewBox="0 0 88 52" className="add-tile-art" aria-hidden>
      <rect x="24" y="5" width="40" height="44" rx="4" className="fill-surface stroke-line" />
      <rect x="36" y="2" width="16" height="7" rx="2.5" fill="#f48a33" />
      {[16, 26, 36].map((y, i) => (
        <g key={y}>
          <rect x="30" y={y} width="6" height="6" rx="1.5" className={i < 2 ? '' : 'fill-paper stroke-line'} fill={i < 2 ? '#30a46c' : undefined} />
          {i < 2 && <path d={`M31.5 ${y + 3}l1.5 1.5 2.5-3`} stroke="#fff" strokeWidth="1.4" fill="none" strokeLinecap="round" />}
          <path d={`M40 ${y + 3}h${i === 1 ? 12 : 17}`} className="stroke-line" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}

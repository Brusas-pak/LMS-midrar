'use client';

import { IdChip } from '@/components/IdChip';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2, ArrowDown, ArrowUp, Check, ClipboardCheck, Download, Eye, EyeOff, Globe, Link2, Pencil, Upload, Video, X } from 'lucide-react';
import { createExam } from '@/app/actions/exams';
import { addLink, archiveActivity, moveActivity, renameActivity, scheduleLiveClass, setActivityFlag, updateLiveClass } from '@/app/actions/content';
import type { ActionResult } from '@/app/actions/courses';
import { IconBtn } from '@/components/tree';
import { Sortable } from '@/components/Sortable';
import { KindIcon, KIND_LABEL, formatSize } from '@/components/kinds';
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
  live?: { when: string; local: string; lead: number; minutes: number; attended: number; batchId: number };
};

/** Beside the class time: when its Zoom link opens, worked out from the time in the box. */
function LinkOpens({ when, lead }: { when: string; lead?: number }) {
  const at = Date.parse(`${when}:00Z`);
  if (Number.isNaN(at)) return null;
  const clock = new Date(at - (lead ?? 15) * 60_000).toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit', hour12: true });
  return (
    <p role="status" className="w-fit rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
      Zoom link opens at {clock}
      <span className="block text-xs font-normal">{lead === undefined ? "15 minutes before the class. A batch's first class opens 30 minutes before." : `${lead} minutes before the class. Students can join from then.`}</span>
    </p>
  );
}

export type ZoomChoice = { id: number; label: string };

export function SectionItems({
  sectionId,
  items,
  canEdit,
  zoomReady,
  zoomAccounts = [],
  recDefault = false,
  manageLive = false,
}: {
  sectionId: number;
  items: Item[];
  canEdit: boolean;
  zoomReady: boolean;
  zoomAccounts?: ZoomChoice[];
  recDefault?: boolean;
  /** Admin outside edit mode: live classes still get Edit and Delete. */
  manageLive?: boolean;
}) {
  return (
    <div className="border-t border-line">
      {items.length === 0 && <p className="px-4 py-3 text-xs text-muted">No content yet.</p>}
      <Sortable kind="activity" parentId={sectionId} ids={items.map((it) => it.id)} disabled={!canEdit && !manageLive} className="divide-y divide-line [&>div]:rounded-none">
        {items.map((it, i) => (
          <Row key={it.id} item={it} canEdit={canEdit} manageLive={manageLive} first={i === 0} last={i === items.length - 1} />
        ))}
      </Sortable>
      {canEdit && <PasteItem sectionId={sectionId} />}
      {canEdit && <AddBar sectionId={sectionId} zoomReady={zoomReady} zoomAccounts={zoomAccounts} recDefault={recDefault} />}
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

function Row({ item, canEdit, manageLive = false, first, last }: { item: Item; canEdit: boolean; manageLive?: boolean; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [liveEdit, setLiveEdit] = useState(false);
  const [lWhen, setLWhen] = useState(item.live?.local ?? '');
  const [lMin, setLMin] = useState(String(item.live?.minutes ?? 60));
  const router = useRouter();
  const deleteLive = () => {
    if (confirm(`Delete the live class "${item.title}"? The meeting is deleted in Zoom too, and the link stops working. The record stays in the archive.`)) {
      run(() => archiveActivity(item.id), () => router.refresh());
    }
  };
  const editLive = () => {
    setTitle(item.title);
    setLWhen(item.live?.local ?? '');
    setLMin(String(item.live?.minutes ?? 60));
    setLiveEdit(true);
  };
  const [title, setTitle] = useState(item.title);
  const { pending, error, run } = useRun();
  const href = item.kind === 'link' ? item.url! : item.kind === 'live' && item.live ? `/admin/batches/${item.live.batchId}/live/${item.id}` : item.kind === 'exam' ? `/admin/exams/${item.id}` : `/api/files/${item.id}`;

  return (
    <div id={`c-${item.id}`} className={`group scroll-mt-24 px-4 py-2.5 target:bg-brand/10 ${item.visible ? '' : 'bg-paper/60'}`}>
      <div className="lesson-row flex items-center gap-3">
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
          <a href={href} target={item.kind === 'exam' || item.kind === 'live' ? undefined : '_blank'} rel="noopener noreferrer" className="min-w-0 flex-1 hover:text-brand-dark">
            <span className="block truncate text-sm font-medium">{item.title}</span>
            <span className="text-xs text-muted">
              {KIND_LABEL[item.kind]}
              {item.live && ` · ${item.live.when} · ${item.live.attended} joined`}
              {item.size ? ` · ${formatSize(item.size)}` : ''}
              {!item.visible && ' · hidden from students'}
              {item.kind === 'exam' && ' · open to add questions, times and see results'}
              {item.allowDownload && item.kind !== 'link' && item.kind !== 'live' && item.kind !== 'exam' && !canEdit && ' · download on'}
              {item.demo && !canEdit && ' · free demo'}
            </span>
          </a>
        )}
        {!editing && <IdChip code={`C-${item.id}`} />}
        {!canEdit && manageLive && item.live && !liveEdit && (
          <span className="flex shrink-0 items-center gap-0.5">
            <IconBtn label="Edit class" onClick={editLive} disabled={pending}>
              <Pencil size={14} />
            </IconBtn>
            <IconBtn label="Delete class (also in Zoom)" onClick={deleteLive} disabled={pending}>
              <Trash2 size={14} />
            </IconBtn>
          </span>
        )}
        {canEdit && !editing && !liveEdit && (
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
            <IconBtn label={item.live ? 'Edit class' : 'Rename item'} onClick={() => (item.live ? editLive() : setEditing(true))}>
              <Pencil size={14} />
            </IconBtn>
            <IconBtn
              label={item.kind === 'live' ? 'Delete class (also in Zoom)' : 'Delete item'}
              onClick={() => {
                const msg = item.kind === 'live'
                  ? `Delete the live class "${item.title}"? The meeting is deleted in Zoom too, and the link stops working. The record stays in the archive.`
                  : `Delete "${item.title}"? Students will not see it any more. A copy stays in the archive.`;
                if (confirm(msg)) run(() => archiveActivity(item.id));
              }}
              disabled={pending}
            >
              <Trash2 size={14} />
            </IconBtn>
          </span>
        )}
      </div>
      {canEdit && !editing && item.kind !== 'live' && item.kind !== 'exam' && (
        <div className="mt-2 flex flex-wrap gap-2 pl-8">
          <Pill
            on={item.demo}
            disabled={pending}
            icon={<Globe size={13} />}
            label="Free demo"
            title={item.demo ? 'Visitors can open this without an account. Press to stop.' : 'Let visitors open this on the course page, without an account'}
            onClick={() => {
              if (!item.demo && !confirm(`Show "${item.title}" as a free demo? Anyone on the website can open it without an account.`)) return;
              run(() => setActivityFlag(item.id, 'is_demo', !item.demo));
            }}
          />
          {item.kind !== 'link' && (
            <Pill
              on={item.allowDownload}
              disabled={pending}
              icon={<Download size={13} />}
              label="Students can download"
              title={item.allowDownload ? 'Enrolled students can save this file. Press to stop.' : 'Let enrolled students save this file'}
              onClick={() => run(() => setActivityFlag(item.id, 'allow_download', !item.allowDownload))}
            />
          )}
          {item.demo && !item.visible && <span className="self-center text-xs text-amber-700">Hidden, so the demo is not shown either.</span>}
        </div>
      )}
      {liveEdit && item.live && (
        <div className="mt-2 space-y-2 rounded-xl border border-line bg-paper/50 p-3">
          <input className="input py-1.5" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Class title" aria-label="Class title" />
          <div className="flex flex-wrap gap-2">
            <label className="text-xs text-muted">
              Class time (Pakistan)
              <input type="datetime-local" className="input py-1.5" value={lWhen} onChange={(e) => setLWhen(e.target.value)} />
            </label>
            <label className="text-xs text-muted">
              Length (minutes)
              <input type="number" min={10} max={600} className="input w-28 py-1.5" value={lMin} onChange={(e) => setLMin(e.target.value)} />
            </label>
          </div>
          <LinkOpens when={lWhen} lead={item.live.lead} />
          <p className="text-xs text-muted">Saved in Zoom too. Students keep the same link in the portal.</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary py-1.5"
              disabled={pending}
              onClick={() => run(() => updateLiveClass(item.id, title, lWhen, Number(lMin)), () => { setLiveEdit(false); router.refresh(); })}
            >
              {pending ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="btn-ghost py-1.5" onClick={() => setLiveEdit(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

type Upload = { name: string; percent: number; error?: string };

function AddBar({ sectionId, zoomReady, zoomAccounts, recDefault }: { sectionId: number; zoomReady: boolean; zoomAccounts: ZoomChoice[]; recDefault: boolean }) {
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
  const [liveAcc, setLiveAcc] = useState('');
  const [liveRec, setLiveRec] = useState(recDefault);
  const [liveAuto, setLiveAuto] = useState(recDefault);
  const [examOpen, setExamOpen] = useState(false);
  const [exam, setExam] = useState({ title: '', opens: '', closes: '', minutes: '30' });
  const [drag, setDrag] = useState(false);
  const [upDemo, setUpDemo] = useState(false);
  const [upDown, setUpDown] = useState(false);
  const { pending, error, run } = useRun();

  const uploadOne = (file: File, index: number) =>
    new Promise<void>((resolve) => {
      const set = (patch: Partial<Upload>) =>
        setUploads((u) => u.map((x, i) => (i === index ? { ...x, ...patch } : x)));
      const xhr = new XMLHttpRequest();
      const q = new URLSearchParams({ section: String(sectionId), name: file.name, demo: upDemo ? '1' : '0', download: upDown ? '1' : '0' });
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
    setUpDemo(false); // a demo is public: chosen again for each upload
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
              Class time (Pakistan)
              <input type="datetime-local" className="input py-1.5" value={liveWhen} onChange={(e) => setLiveWhen(e.target.value)} />
            </label>
            <label className="text-xs text-muted">
              Length (minutes)
              <input type="number" min={10} max={600} className="input w-28 py-1.5" value={liveMin} onChange={(e) => setLiveMin(e.target.value)} />
            </label>
            <label className="text-xs text-muted">
              Zoom account
              <select className="input py-1.5" value={liveAcc} onChange={(e) => setLiveAcc(e.target.value)}>
                <option value="">Main account</option>
                {zoomAccounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </label>
          </div>
          <LinkOpens when={liveWhen} />
          <div className="space-y-1.5 rounded-xl border border-line p-2.5">
            <Toggle
              on={liveRec}
              onChange={(v) => {
                setLiveRec(v);
                if (!v) setLiveAuto(false);
              }}
              label="Record in Zoom cloud"
              hint="Needs a paid Zoom plan."
            />
            <Toggle
              on={liveAuto}
              onChange={(v) => {
                setLiveAuto(v);
                if (v) setLiveRec(true);
              }}
              label="Upload the recording here by itself"
              hint={liveAuto ? 'After class, the recording is added to this section.' : 'Off: nothing is added; you upload the video yourself.'}
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary py-1.5"
              disabled={pending}
              onClick={() =>
                run(() => scheduleLiveClass(sectionId, liveTitle, liveWhen, Number(liveMin), { account: liveAcc ? Number(liveAcc) : null, record: liveRec, autoAdd: liveAuto }), () => {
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
        <div
          className={`grid grid-cols-2 gap-2.5 sm:grid-cols-4 ${zoomReady ? '' : 'sm:grid-cols-3'}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            onFiles(e.dataTransfer.files);
          }}
        >
          {zoomReady && (
            <button type="button" onClick={() => setLiveOpen(true)} className="add-tile">
              <ArtLive />
              <span className="add-tile-label"><Video size={14} /> Live class</span>
              <span className="add-tile-hint">Zoom, inside the portal</span>
            </button>
          )}
          <label className={`add-tile ${drag ? 'add-tile-on' : ''}`} title="PDF, images, video, audio, Word / PowerPoint / Excel">
            <ArtFiles />
            <span className="add-tile-label"><Upload size={14} /> {drag ? 'Drop here' : 'Upload'}</span>
            <span className="add-tile-hint">or drag files here</span>
            <input
              ref={fileRef}
              type="file"
              multiple
              className="sr-only"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mp3,.m4a,.docx,.pptx,.xlsx"
              onChange={(e) => onFiles(e.target.files)}
            />
          </label>
          <button type="button" onClick={() => setLinkOpen(true)} className="add-tile">
            <ArtLink />
            <span className="add-tile-label"><Link2 size={14} /> Link</span>
            <span className="add-tile-hint">YouTube, Drive, website</span>
          </button>
          <button type="button" onClick={() => setExamOpen(true)} className="add-tile">
            <ArtExam />
            <span className="add-tile-label"><ClipboardCheck size={14} /> Exam</span>
            <span className="add-tile-hint">Timed, marked for you</span>
          </button>
          <div className="col-span-full flex flex-wrap items-center gap-2 text-xs text-muted">
            Next upload:
            <Pill on={upDemo} icon={<Globe size={13} />} label="Free demo" title="Visitors can open it on the course page, without an account" onClick={() => setUpDemo(!upDemo)} />
            <Pill on={upDown} icon={<Download size={13} />} label="Students can download" title="Enrolled students can save the file" onClick={() => setUpDown(!upDown)} />
          </div>
        </div>
      )}
    </div>
  );
}

/** A small on/off switch shown as a pill. */
function Pill({ on, label, title, icon, disabled, onClick }: { on: boolean; label: string; title: string; icon: React.ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition disabled:opacity-50 ${on ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line text-muted hover:border-brand hover:text-ink'}`}
    >
      {icon} {label} <span className={`h-2 w-2 rounded-full ${on ? 'bg-brand' : 'bg-line'}`} aria-hidden />
    </button>
  );
}

/** An on/off switch with a label. */
function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3 text-left">
      <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? 'bg-brand' : 'bg-line'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
      <span className="text-xs">
        <span className="block font-semibold">{label}</span>
        <span className="text-muted">{hint}</span>
      </span>
    </button>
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

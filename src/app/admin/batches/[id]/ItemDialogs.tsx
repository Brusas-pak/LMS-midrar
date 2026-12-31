'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { CirclePlay, ClipboardCheck, Download, Eye, FolderOpen, Globe, Link2, Timer, Upload, X } from 'lucide-react';
import { KIND_LABEL, KindIcon, formatSize } from '@/components/kinds';
import { Switch, Switches, Window, WindowButtons } from '@/components/Window';

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mp3,.m4a,.docx,.pptx,.xlsx';
const KINDS: Record<string, string> = { pdf: 'pdf', jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', mp4: 'video', webm: 'video', mp3: 'audio', m4a: 'audio', docx: 'document', pptx: 'document', xlsx: 'document' };
const kindOf = (name: string) => KINDS[name.split('.').pop()?.toLowerCase() ?? ''] ?? null;

type Flags = { demo: boolean; download: boolean };

/** What can be set for one kind of file: only a video can be a free demo. */
function FileSwitches({ kind, office = true, on, set, children }: { kind: string; /** false = a teacher, who cannot put a video on the public site */ office?: boolean; on: Flags; set: (f: Flags) => void; children?: ReactNode }) {
  const what = kind === 'video' ? 'video' : 'file';
  return (
    <Switches>
      {kind === 'video' && office && (
        <Switch
          icon={<Globe size={19} />} on={on.demo} label="Free demo" onChange={(demo) => set({ ...on, demo })}
          hint={on.demo ? 'Anyone can watch it on the course page, without an account.' : 'Only students of this batch can watch it.'}
        />
      )}
      <Switch
        icon={<Download size={19} />} on={on.download} label="Students can download" onChange={(download) => set({ ...on, download })}
        hint={on.download ? `Students of this batch can save the ${what} on their device.` : kind === 'document' ? 'Word, PowerPoint and Excel cannot be read in the portal. Turn this on, or upload a PDF.' : 'They open it here in the portal only.'}
      />
      {children}
    </Switches>
  );
}

const Shown = ({ on, set, exam = false }: { on: boolean; set: (v: boolean) => void; exam?: boolean }) => (
  <Switch icon={<Eye size={19} />} on={on} label="Show to students" onChange={set} hint={on ? 'Students see it in their course.' : exam ? 'Hidden. Turn it on when the questions are ready.' : 'Hidden from students.'} />
);

export type NewFile = Flags & { file: File; title: string };

/** Files for a section: chosen or dropped here, named, and each with the choices that belong to its kind. */
export function UploadDialog({ first = [], office, onUpload, onClose }: { first?: File[]; office?: boolean; onUpload: (f: NewFile[]) => void; onClose: () => void }) {
  const wrap = (list: File[]): NewFile[] => list.map((file) => ({ file, title: file.name.replace(/\.[^.]+$/, '').slice(0, 150), demo: false, download: false }));
  const [files, setFiles] = useState(() => wrap(first));
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const good = files.filter((f) => kindOf(f.file.name));
  const add = (l: FileList | null) => l?.length && setFiles((old) => [...old, ...wrap(Array.from(l))]);
  const patch = (i: number, p: Partial<NewFile>) => setFiles((old) => old.map((f, k) => (k === i ? { ...f, ...p } : f)));
  const noName = good.some((f) => !f.title.trim());

  return (
    <Window
      icon={<Upload size={21} />} title="Upload files" sub="Videos, PDFs, pictures, audio, Word, PowerPoint and Excel."
      onSubmit={() => good.length > 0 && !noName && onUpload(good)} onClose={onClose}
      footer={
        <WindowButtons
          hint={noName ? 'Every file needs a name' : good.length ? 'You can go on working while they upload.' : 'Choose at least one file'}
          save={good.length > 1 ? `Upload ${good.length} files` : 'Upload'} saving="Uploading…" busy={false} disabled={!good.length || noName} onClose={onClose}
        />
      }
    >
      <button
        type="button"
        data-first
        onClick={() => pick.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={`flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed px-5 text-center transition hover:border-brand hover:bg-brand-soft/40 ${files.length ? 'py-5' : 'py-11'} ${over ? 'border-brand bg-brand-soft/60' : 'border-line'}`}
      >
        <FolderOpen size={files.length ? 24 : 34} className="text-brand" />
        <span className="text-[15px] font-semibold">{over ? 'Drop them here' : files.length ? 'Add more files' : 'Choose files or drop them here'}</span>
      </button>
      <input ref={pick} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      {files.length > 0 && (
        <ul className="!mt-5 space-y-4">
          {files.map((f, i) => {
            const kind = kindOf(f.file.name);
            return (
              <li key={`${f.file.name}-${f.file.lastModified}-${i}`} className="unfold rounded-2xl border border-line p-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-paper"><KindIcon kind={kind ?? 'pdf'} size={21} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold" dir="auto">{f.file.name}</p>
                    <p className={`text-sm ${kind ? 'text-muted' : 'text-red-600'}`}>{kind ? `${KIND_LABEL[kind]} · ${formatSize(f.file.size)}` : 'This type of file cannot be uploaded'}</p>
                  </div>
                  <button type="button" aria-label={`Take out ${f.file.name}`} onClick={() => setFiles((old) => old.filter((_, k) => k !== i))} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition hover:bg-paper hover:text-ink"><X size={17} /></button>
                </div>
                {kind && (
                  <div className="mt-4 space-y-4">
                    <input dir="auto" aria-label={`Name students see for ${f.file.name}`} placeholder="Name students see" maxLength={150} className="input cd-field" value={f.title} onChange={(e) => patch(i, { title: e.target.value })} />
                    <FileSwitches kind={kind} office={office} on={f} set={(p) => patch(i, p)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Window>
  );
}

function parseLink(v: string) {
  try {
    const u = new URL(v.trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u : null;
  } catch {
    return null;
  }
}
/** Where a link leads, in plain words. */
function site(u: URL) {
  const h = u.hostname.replace(/^(www|m)\./, '');
  const is = (d: string) => h === d || h.endsWith(`.${d}`);
  if (is('youtube.com') || h === 'youtu.be') return { name: 'YouTube video', icon: <CirclePlay size={21} className="text-red-500" /> };
  if (is('drive.google.com') || is('docs.google.com')) return { name: 'Google Drive', icon: <FolderOpen size={21} className="text-emerald-600" /> };
  return { name: h, icon: <Globe size={21} className="text-sky-600" /> };
}

type Edited = { title: string; url?: string; visible?: boolean; demo?: boolean; download?: boolean };

/** A link: new (no `start`) or changed. */
export function LinkDialog({ start, pending, error, onSave, onClose }: { start?: { title: string; url: string; visible: boolean }; pending: boolean; error: string; onSave: (l: Edited) => void; onClose: () => void }) {
  const id = useId();
  const [title, setTitle] = useState(start?.title ?? '');
  const [url, setUrl] = useState(start?.url ?? '');
  const [visible, setVisible] = useState(start?.visible ?? true);
  const u = parseLink(url);
  const at = u && site(u);
  const missing = !url.trim() ? 'Paste the link' : !u ? 'Paste the full link, starting with https://' : !title.trim() ? 'Write the name' : '';
  return (
    <Window
      icon={<Link2 size={21} />} title={start ? 'Edit link' : 'New link'} sub="It opens in a new tab for students." busy={pending} error={error}
      onSubmit={() => !missing && onSave({ title, url: url.trim(), visible })} onClose={onClose}
      footer={<WindowButtons hint={missing} save={start ? 'Save changes' : 'Add link'} saving="Saving…" busy={pending} disabled={!!missing} onClose={onClose} />}
    >
      <div>
        <label htmlFor={`${id}-u`} className="cd-label">Link</label>
        <input id={`${id}-u`} data-first={start ? undefined : true} type="url" inputMode="url" className="input cd-field" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        {u && at && (
          <p className="unfold mt-3 flex items-center gap-3 rounded-2xl bg-paper px-4 py-3">
            {at.icon}
            <span className="min-w-0"><b className="block text-sm">{at.name}</b><span className="block truncate text-sm text-muted">{u.hostname + (u.pathname === '/' ? '' : u.pathname)}</span></span>
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${id}-t`} className="cd-label">Name students see</label>
        <input id={`${id}-t`} dir="auto" className="input cd-field" maxLength={150} placeholder="For example: Lecture 5 notes" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {start && <Switches><Shown on={visible} set={setVisible} /></Switches>}
    </Window>
  );
}

/** A file or an exam that is already in the section. */
export function FileDialog({ kind, office, start, size, pending, error, onSave, onClose }: { kind: string; office?: boolean; start: { title: string; visible: boolean } & Flags; size: number | null; pending: boolean; error: string; onSave: (f: Edited) => void; onClose: () => void }) {
  const id = useId();
  const [v, setV] = useState(start);
  const file = kind !== 'exam';
  const missing = v.title.trim() ? '' : 'Write the name';
  return (
    <Window
      icon={<KindIcon kind={kind} size={22} />} title={`Edit ${kind === 'pdf' ? 'PDF' : (KIND_LABEL[kind] ?? 'file').toLowerCase()}`} sub={size ? formatSize(size) : undefined} busy={pending} error={error}
      onSubmit={() => !missing && onSave(file ? v : { title: v.title, visible: v.visible })} onClose={onClose}
      footer={<WindowButtons hint={missing || (v.demo && !v.visible ? 'Hidden, so the demo is not shown either.' : '')} save="Save changes" saving="Saving…" busy={pending} disabled={!!missing} onClose={onClose} />}
    >
      <div>
        <label htmlFor={`${id}-t`} className="cd-label">Name students see</label>
        <input id={`${id}-t`} data-first dir="auto" className="input cd-field" maxLength={150} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </div>
      {file ? (
        <FileSwitches kind={kind} office={office} on={v} set={(f) => setV({ ...v, ...f })}><Shown on={v.visible} set={(visible) => setV({ ...v, visible })} /></FileSwitches>
      ) : (
        <Switches><Shown exam on={v.visible} set={(visible) => setV({ ...v, visible })} /></Switches>
      )}
    </Window>
  );
}

const TIMES = [15, 30, 45, 60];
export function ExamDialog({ pending, error, onSave, onClose }: { pending: boolean; error: string; onSave: (e: { title: string; opens: string; closes: string; minutes: number }) => void; onClose: () => void }) {
  const id = useId();
  const [title, setTitle] = useState('');
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState('');
  const [minutes, setMinutes] = useState('30');
  const mins = Number(minutes);
  const missing = !title.trim() ? 'Write the exam name' : !(mins >= 1 && mins <= 600) ? 'Time must be 1 to 600 minutes' : !opens ? 'Choose when it opens' : !closes ? 'Choose when it closes' : closes <= opens ? 'It must close after it opens' : '';
  return (
    <Window
      icon={<ClipboardCheck size={21} />} title="New exam" sub="You add the questions on the next page." busy={pending} error={error}
      onSubmit={() => !missing && onSave({ title, opens, closes, minutes: mins })} onClose={onClose}
      footer={<WindowButtons hint={missing || 'Hidden from students until you show it.'} save="Create exam" saving="Creating…" busy={pending} disabled={!!missing} onClose={onClose} />}
    >
      <div>
        <label htmlFor={`${id}-t`} className="cd-label">Exam name</label>
        <input id={`${id}-t`} data-first dir="auto" className="input cd-field" maxLength={150} placeholder="For example: Hadith-III midterm" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <fieldset>
        <legend className="cd-label"><Timer size={16} className="mr-1.5 inline -translate-y-px text-brand" />Time to finish</legend>
        <div className="flex flex-wrap gap-2">
          {TIMES.map((m) => <button key={m} type="button" aria-pressed={mins === m} onClick={() => setMinutes(String(m))} className="cd-pick min-h-13 px-4 text-sm font-semibold">{m} min</button>)}
          <span className="relative">
            <input type="number" inputMode="numeric" min={1} max={600} aria-label="Time in minutes" className="input cd-field !w-26 !pr-11 tabular-nums" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-muted">min</span>
          </span>
        </div>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-o`} className="cd-label">Opens <span className="font-normal text-muted">(Pakistan)</span></label>
          <input id={`${id}-o`} type="datetime-local" className="input cd-field" value={opens} onChange={(e) => setOpens(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`${id}-c`} className="cd-label">Closes <span className="font-normal text-muted">(Pakistan)</span></label>
          <input id={`${id}-c`} type="datetime-local" className="input cd-field" value={closes} onChange={(e) => setCloses(e.target.value)} />
        </div>
      </div>
    </Window>
  );
}

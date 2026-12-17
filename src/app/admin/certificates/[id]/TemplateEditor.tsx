'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, Award, Check, Download, Pencil, RotateCcw, Save, Ban, X } from 'lucide-react';
import { archiveTemplate, issueCertificates, renameCertificate, saveTemplate, setCertificateRevoked } from '@/app/actions/certificates';
import { imgUrl } from '@/components/ImageUpload';
import { CertificateCanvas, type CertificateHandle, type CertValues } from '@/components/CertificateCanvas';
import { FIELD_LABEL, FIELD_ORDER, certDate, type Field, type FieldName, type Fields, type FontName } from '@/lib/certificateFields';

export type BatchPick = { id: number; title: string; course: string; students: { id: number; name: string; email: string; has: boolean }[] };
export type Issued = { id: number; name: string; course: string; issuedOn: string; code: string; revoked: boolean; batch: string; email: string };
type Tpl = { id: number; title: string; imageKey: string; width: number; height: number; fields: Fields };

const SAMPLE_CODE = 'AM-ABCD-2345';
const todayIso = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10); // Pakistan date
const origin = () => (typeof window === 'undefined' ? '' : window.location.origin);
const FONT_LABEL: Record<FontName, string> = { script: 'Handwritten', serif: 'Serif (Amiri)', sans: 'Sans' };

export function TemplateEditor({ template, batches, issued, canEdit }: { template: Tpl; batches: BatchPick[]; issued: Issued[]; canEdit: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState(template.title);
  const [fields, setFields] = useState<Fields>(template.fields);
  const [picked, setPicked] = useState<FieldName>('name');
  const [sample, setSample] = useState('Muhammad Abdullah Khan');
  const [courseText, setCourseText] = useState('');
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<FieldName | null>(null);

  const values: CertValues = useMemo(
    () => ({ name: sample || 'Student name', course: courseText || 'Course name', date: certDate(todayIso()), code: SAMPLE_CODE, verifyUrl: `${origin()}/verify/${SAMPLE_CODE}` }),
    [sample, courseText]
  );
  const tplForCanvas = useMemo(
    () => ({ imageUrl: imgUrl(template.imageKey), width: template.width, height: template.height, fields }),
    [template.imageKey, template.width, template.height, fields]
  );

  const setField = (k: FieldName, patch: Partial<Field>) => {
    setFields((f) => ({ ...f, [k]: { ...f[k], ...patch } }));
    setDirty(true);
  };

  const move = (e: React.PointerEvent) => {
    const k = drag.current;
    const r = box.current?.getBoundingClientRect();
    if (!k || !r) return;
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    setField(k, { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
  };

  const save = () =>
    start(async () => {
      setMsg('');
      const r = await saveTemplate(template.id, title, fields);
      if (!r.ok) return setMsg(r.error);
      setDirty(false);
      setMsg('Saved.');
    });

  const f = fields[picked];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        {canEdit ? (
          <input
            className="input max-w-md text-lg font-bold"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
          />
        ) : (
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        )}
        {canEdit && (
          <>
            <button type="button" className="btn-primary" disabled={pending || !dirty} onClick={save}>
              <Save size={16} /> {dirty ? 'Save layout' : 'Saved'}
            </button>
            <button
              type="button"
              className="btn-ghost text-red-700"
              disabled={pending}
              onClick={() =>
                confirm('Archive this template? Certificates already given stay valid.') &&
                start(async () => {
                  await archiveTemplate(template.id);
                  router.push('/admin/certificates');
                })
              }
            >
              <Archive size={16} /> Archive
            </button>
          </>
        )}
        {msg && <span className="text-sm text-muted">{msg}</span>}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <div
            ref={box}
            className="relative select-none touch-none"
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerLeave={() => (drag.current = null)}
          >
            <CertificateCanvas template={tplForCanvas} values={values} />
            {canEdit &&
              FIELD_ORDER.filter((k) => fields[k].on).map((k) => (
                <button
                  key={k}
                  type="button"
                  title={`Drag to move: ${FIELD_LABEL[k]}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    drag.current = k;
                    setPicked(k);
                  }}
                  className="group absolute -translate-x-1/2 -translate-y-1/2 cursor-move p-1.5"
                  style={{ left: `${fields[k].x * 100}%`, top: `${fields[k].y * 100}%` }}
                >
                  {/* A small dot on the exact spot, so the text under it stays visible. */}
                  <span className={`block size-3.5 rounded-full border-2 border-white shadow ring-1 ring-black/30 ${picked === k ? 'bg-brand' : 'bg-gray-700'}`} />
                  <span
                    className={`pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold text-white shadow ${
                      picked === k ? 'bg-brand' : 'bg-black/60 opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {FIELD_LABEL[k]}
                  </span>
                </button>
              ))}
          </div>
          <p className="mt-2 text-xs text-muted">Drag the dots on the picture: each dot is the middle of its text. Long names shrink by themselves to stay inside their width.</p>
        </div>

        <aside className="card h-fit space-y-4 p-5 xl:sticky xl:top-20">
          <div>
            <label className="label" htmlFor="sample">Try a name</label>
            <input id="sample" dir="auto" className="input" value={sample} onChange={(e) => setSample(e.target.value)} />
            <p className="mt-1 text-xs text-muted">Type an Urdu name too, to see how it looks.</p>
          </div>

          {canEdit && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {FIELD_ORDER.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPicked(k)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${picked === k ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line text-muted'}`}
                  >
                    {FIELD_LABEL[k]} {!fields[k].on && '· off'}
                  </button>
                ))}
              </div>

              <div className="space-y-3 rounded-xl bg-paper/60 p-3">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={f.on} disabled={picked === 'name'} onChange={(e) => setField(picked, { on: e.target.checked })} />
                  Print {FIELD_LABEL[picked].toLowerCase()}
                </label>
                {picked === 'course' && (
                  <p className="text-xs text-muted">Turn this on only if the design does not already print the course.</p>
                )}
                {picked === 'qr' && <p className="text-xs text-muted">Scanning it opens the verify page for that certificate.</p>}
                {picked !== 'qr' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-muted">
                      Font
                      <select className="input mt-1 py-1.5" value={f.font} onChange={(e) => setField(picked, { font: e.target.value as FontName })}>
                        {(Object.keys(FONT_LABEL) as FontName[]).map((x) => (
                          <option key={x} value={x}>{FONT_LABEL[x]}</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-end gap-2 pb-2 text-xs text-muted">
                      <input type="checkbox" checked={f.bold} onChange={(e) => setField(picked, { bold: e.target.checked })} /> Bold
                    </label>
                  </div>
                )}
                <label className="block text-xs text-muted">
                  Size
                  <input
                    type="range"
                    className="w-full"
                    min={picked === 'qr' ? 0.04 : 0.008}
                    max={picked === 'qr' ? 0.3 : 0.14}
                    step={0.001}
                    value={f.size}
                    onChange={(e) => setField(picked, { size: Number(e.target.value) })}
                  />
                </label>
                {picked !== 'qr' && (
                  <label className="block text-xs text-muted">
                    Widest it may get
                    <input type="range" className="w-full" min={0.1} max={1} step={0.01} value={f.maxWidth} onChange={(e) => setField(picked, { maxWidth: Number(e.target.value) })} />
                  </label>
                )}
                <label className="flex items-center gap-2 text-xs text-muted">
                  Colour
                  <input type="color" value={f.color} onChange={(e) => setField(picked, { color: e.target.value })} className="h-8 w-12 rounded border border-line" />
                  <span className="font-mono">{f.color}</span>
                </label>
              </div>
            </>
          )}
        </aside>
      </div>

      {canEdit && <IssuePanel templateId={template.id} batches={batches} courseText={courseText} setCourseText={setCourseText} />}

      <IssuedList template={tplForCanvas} issued={issued} canEdit={canEdit} />
    </div>
  );
}

function IssuePanel({
  templateId, batches, courseText, setCourseText,
}: { templateId: number; batches: BatchPick[]; courseText: string; setCourseText: (v: string) => void }) {
  const [batchId, setBatchId] = useState<number | null>(batches[0]?.id ?? null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [date, setDate] = useState(todayIso);
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();
  const batch = batches.find((b) => b.id === batchId);
  const open = batch?.students.filter((s) => !s.has) ?? [];

  return (
    <section className="card p-5">
      <h2 className="mb-1 flex items-center gap-2 text-lg font-bold tracking-tight"><Award size={18} /> Give certificates</h2>
      <p className="mb-4 text-sm text-muted">Pick a batch and the students who completed it. Students who already have this certificate are skipped.</p>
      {batches.length === 0 ? (
        <p className="text-sm text-muted">No batch has enrolled students yet.</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="space-y-3">
            <label className="label" htmlFor="batch">Batch</label>
            <select
              id="batch"
              className="input"
              value={batchId ?? ''}
              onChange={(e) => {
                setBatchId(Number(e.target.value));
                setChosen([]);
              }}
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.course} · {b.title}</option>
              ))}
            </select>
            <label className="label" htmlFor="course">Course text (only if printed)</label>
            <input id="course" dir="auto" className="input" placeholder={batch?.course} value={courseText} onChange={(e) => setCourseText(e.target.value)} />
            <label className="label" htmlFor="date">Date on certificate</label>
            <input id="date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
            <button
              type="button"
              className="btn-primary w-full"
              disabled={pending || !chosen.length}
              onClick={() =>
                start(async () => {
                  setMsg('');
                  const r = await issueCertificates(templateId, batchId!, chosen, courseText || batch?.course || '', date);
                  if (!r.ok) return setMsg(r.error);
                  setChosen([]);
                  setMsg(`Given to ${r.issued} student${r.issued === 1 ? '' : 's'}${r.skipped ? ` · ${r.skipped} skipped (already had it)` : ''}.`);
                })
              }
            >
              {pending ? 'Giving…' : `Give to ${chosen.length} student${chosen.length === 1 ? '' : 's'}`}
            </button>
            {msg && <p className="text-sm text-muted">{msg}</p>}
          </div>
          <div className="rounded-xl border border-line">
            <div className="flex items-center justify-between border-b border-line px-3 py-2 text-xs text-muted">
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={open.length > 0 && chosen.length === open.length}
                  onChange={(e) => setChosen(e.target.checked ? open.map((s) => s.id) : [])}
                />
                All without it ({open.length})
              </label>
              <span>{batch?.students.length ?? 0} enrolled</span>
            </div>
            <ul className="max-h-80 divide-y divide-line/60 overflow-y-auto">
              {batch?.students.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={s.has}
                    checked={chosen.includes(s.id)}
                    onChange={(e) => setChosen((c) => (e.target.checked ? [...c, s.id] : c.filter((x) => x !== s.id)))}
                  />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="hidden truncate text-xs text-muted sm:inline">{s.email}</span>
                  {s.has && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Has it</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function IssuedList({ template, issued, canEdit }: { template: { imageUrl: string; width: number; height: number; fields: Fields }; issued: Issued[]; canEdit: boolean }) {
  const [viewing, setViewing] = useState<Issued | null>(null);
  const [q, setQ] = useState('');
  const list = issued.filter((c) => !q || `${c.name} ${c.email} ${c.code}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight">Given ({issued.filter((c) => !c.revoked).length})</h2>
        <input className="input max-w-xs py-1.5" placeholder="Search name, email or code" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {issued.length === 0 ? (
        <p className="card p-6 text-sm text-muted">Not given to anyone yet.</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="p-3">Name on certificate</th>
                <th className="p-3">Batch</th>
                <th className="p-3">Date</th>
                <th className="p-3">Code</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <IssuedLine key={c.id} c={c} canEdit={canEdit} onView={() => setViewing(c)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {viewing && <Viewer template={template} c={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}

function IssuedLine({ c, canEdit, onView }: { c: Issued; canEdit: boolean; onView: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (!r.ok) setError(r.error || 'Could not save.');
      else after?.();
    });
  return (
    <tr className={`border-b border-line/60 last:border-0 ${c.revoked ? 'opacity-50' : ''}`}>
      <td className="p-3">
        {editing ? (
          <div className="flex items-center gap-1">
            <input dir="auto" className="input py-1" value={name} onChange={(e) => setName(e.target.value)} />
            <button type="button" title="Save" className="p-1 text-emerald-700" disabled={pending} onClick={() => run(() => renameCertificate(c.id, name), () => setEditing(false))}>
              <Check size={16} />
            </button>
            <button type="button" title="Cancel" className="p-1 text-muted" onClick={() => { setName(c.name); setEditing(false); }}>
              <X size={16} />
            </button>
          </div>
        ) : (
          <p dir="auto" className="font-medium">{c.name} {c.revoked && <span className="ml-1 text-xs text-red-700">(revoked)</span>}</p>
        )}
        <p className="text-xs text-muted">{c.email}</p>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </td>
      <td className="p-3 text-muted">{c.batch}</td>
      <td className="p-3 text-muted">{certDate(c.issuedOn)}</td>
      <td className="p-3 font-mono text-xs">{c.code}</td>
      <td className="p-3">
        <div className="flex justify-end gap-1">
          <button type="button" title="See and download" className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-brand-dark" onClick={onView}>
            <Download size={16} />
          </button>
          {canEdit && !editing && (
            <button type="button" title="Fix the name" className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-brand-dark" onClick={() => setEditing(true)}>
              <Pencil size={16} />
            </button>
          )}
          {canEdit &&
            (c.revoked ? (
              <button type="button" title="Make valid again" className="rounded-lg p-1.5 text-muted hover:bg-paper" disabled={pending} onClick={() => run(() => setCertificateRevoked(c.id, false))}>
                <RotateCcw size={16} />
              </button>
            ) : (
              <button
                type="button"
                title="Revoke (shows as not valid)"
                className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-red-700"
                disabled={pending}
                onClick={() => confirm(`Revoke the certificate of ${c.name}? The verify page will show it as not valid.`) && run(() => setCertificateRevoked(c.id, true))}
              >
                <Ban size={16} />
              </button>
            ))}
        </div>
      </td>
    </tr>
  );
}

export function Viewer({ template, c, onClose }: { template: { imageUrl: string; width: number; height: number; fields: Fields }; c: Issued; onClose: () => void }) {
  const ref = useRef<CertificateHandle>(null);
  const [busy, setBusy] = useState(false);
  const values = useMemo<CertValues>(
    () => ({ name: c.name, course: c.course, date: certDate(c.issuedOn), code: c.code, verifyUrl: `${origin()}/verify/${c.code}` }),
    [c]
  );
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-5xl rounded-2xl bg-surface p-4" onClick={(e) => e.stopPropagation()}>
        <CertificateCanvas ref={ref} template={template} values={values} />
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Close</button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await ref.current?.pdf(`${c.name} certificate`);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download size={16} /> {busy ? 'Making PDF…' : 'Download PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}

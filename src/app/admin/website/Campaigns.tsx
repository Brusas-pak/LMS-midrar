'use client';

import { removeRow } from '@/lib/removeRow';
import { useState, useTransition } from 'react';
import { Archive, ArrowDown, ArrowUp, ExternalLink, Eye, EyeOff, Megaphone, Pencil, Plus, X } from 'lucide-react';
import { archiveCampaign, moveCampaign, saveCampaign, setCampaignVisible, type CampaignInput } from '@/app/actions/campaigns';
import type { ActionResult } from '@/app/actions/courses';
import { ImageUpload, imgUrl } from '@/components/ImageUpload';
import { IconBtn } from '@/components/tree';
import { EMPTY_CAMPAIGN, type CampaignData } from '@/lib/campaign';

export type CampaignRow = CampaignInput & { id: number; visible: boolean; over: boolean };

const NEW: CampaignInput = { title: '', imageKey: null, showUntil: '', data: { ...EMPTY_CAMPAIGN, facts: [{ label: 'Dates', value: '' }], options: [{ name: '', note: '', price: '' }] } };

export function Campaigns({ rows }: { rows: CampaignRow[] }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (!r.ok) setError(r.error);
    });
  const now = rows.find((r) => r.id === editing);
  if (editing === 'new' || now) return <Editor key={String(editing)} initial={now ?? NEW} id={now?.id ?? null} onDone={() => setEditing(null)} />;

  return (
    <div className="space-y-4">
      <button type="button" className="btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> Add a campaign</button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {rows.length === 0 && (
        <div className="card p-8 text-center text-sm text-muted"><Megaphone className="mx-auto mb-2 text-brand" size={30} /> No campaigns yet. Add one, for example an Umrah group.</div>
      )}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4">
        {rows.map((c, i) => (
          <li key={c.id} className="card flex flex-col overflow-hidden">
            <div className="aspect-[2/1] bg-paper">
              {c.imageKey ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imgUrl(c.imageKey)} alt="" className={`h-full w-full object-cover ${c.visible ? '' : 'opacity-60'}`} />
              ) : (
                <div className="grid h-full place-items-center text-brand"><Megaphone size={30} /></div>
              )}
            </div>
            <div className="flex flex-1 flex-col p-4">
              <p className="font-semibold">{c.title} {c.data.accent}</p>
              <p className={`mt-0.5 text-xs font-semibold ${c.visible && !c.over ? 'text-emerald-700' : 'text-amber-700'}`}>{c.over ? 'Over: its last day has passed' : c.visible ? 'On the website now' : 'Hidden: only admins can open it'}</p>
              <div className="mt-auto flex flex-wrap items-center gap-0.5 pt-3">
                <IconBtn label="Move up" onClick={() => run(() => moveCampaign(c.id, 'up'))} disabled={pending || i === 0}><ArrowUp size={14} /></IconBtn>
                <IconBtn label="Move down" onClick={() => run(() => moveCampaign(c.id, 'down'))} disabled={pending || i === rows.length - 1}><ArrowDown size={14} /></IconBtn>
                <IconBtn label={c.visible ? 'Hide from the website' : 'Show on the website'} onClick={() => run(() => setCampaignVisible(c.id, !c.visible))} disabled={pending}>{c.visible ? <Eye size={14} /> : <EyeOff size={14} />}</IconBtn>
                <IconBtn label="Edit" onClick={() => setEditing(c.id)}><Pencil size={14} /></IconBtn>
                <IconBtn label="Archive" onClick={(e) => { const at = e.currentTarget; run(() => removeRow(at, { title: `Archive “${c.title}”?`, text: 'It is hidden, not deleted.', word: 'Archive' }, () => archiveCampaign(c.id))); }} disabled={pending}><Archive size={14} /></IconBtn>
                <a href={`/offers/${c.id}`} target="_blank" rel="noopener" className="ml-auto inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-brand-dark hover:underline">Open the page <ExternalLink size={13} /></a>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Field = { key: string; label: string; wide?: boolean; long?: boolean; max: number };

/** Lines of the same kind (options, points, questions): add, fill, take away. */
function Lines<T extends Record<string, string>>({ title, hint, fields, value, onChange, max, add }: { title: string; hint: string; fields: Field[]; value: T[]; onChange: (v: T[]) => void; max: number; add: string }) {
  const empty = () => Object.fromEntries(fields.map((f) => [f.key, ''])) as T;
  return (
    <fieldset>
      <legend className="font-semibold">{title}</legend>
      <p className="mb-2 text-xs text-muted">{hint}</p>
      <div className="space-y-2">
        {value.map((row, i) => (
          <div key={i} className="flex items-start gap-2">
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-6">
              {fields.map((f) => {
                const p = { className: `input ${f.long ? 'min-h-20' : ''} ${f.wide ? 'sm:col-span-6' : fields.length === 2 ? 'sm:col-span-3' : 'sm:col-span-2'}`, value: row[f.key] ?? '', maxLength: f.max, placeholder: f.label, 'aria-label': `${title} ${i + 1}: ${f.label}` };
                const change = (v: string) => onChange(value.map((r, k) => (k === i ? { ...r, [f.key]: v } : r)));
                return f.long ? <textarea key={f.key} {...p} onChange={(e) => change(e.target.value)} /> : <input key={f.key} {...p} onChange={(e) => change(e.target.value)} />;
              })}
            </div>
            <button type="button" aria-label={`Remove ${title} ${i + 1}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:text-red-600" onClick={() => onChange(value.filter((_, k) => k !== i))}><X size={16} /></button>
          </div>
        ))}
        {value.length < max && <button type="button" className="btn-ghost" onClick={() => onChange([...value, empty()])}><Plus size={15} /> {add}</button>}
      </div>
    </fieldset>
  );
}

function Editor({ initial, id, onDone }: { initial: CampaignInput; id: number | null; onDone: () => void }) {
  const [v, setV] = useState<CampaignInput>({ title: initial.title, imageKey: initial.imageKey, showUntil: initial.showUntil, data: initial.data });
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const d = v.data;
  const set = (p: Partial<CampaignData>) => setV((x) => ({ ...x, data: { ...x.data, ...p } }));
  const text = (k: 'kicker' | 'arabic' | 'accent' | 'dateLabel' | 'optionsTitle' | 'optionsNote' | 'cardsTitle' | 'whatsapp' | 'button', label: string, max: number, placeholder = '') => (
    <label className="block"><span className="label">{label}</span><input className="input" dir={k === 'arabic' ? 'rtl' : undefined} value={d[k]} maxLength={max} placeholder={placeholder} onChange={(e) => set({ [k]: e.target.value })} /></label>
  );
  return (
    <form
      className="card max-w-4xl space-y-7 p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError('');
          const r = await saveCampaign(id, v);
          if (r.ok) onDone();
          else setError(r.error);
        });
      }}
    >
      <h2 className="text-lg font-bold tracking-tight">{id === null ? 'New campaign' : 'Edit campaign'}</h2>
      <div className="grid gap-5 md:grid-cols-[17rem_minmax(0,1fr)]">
        <div><span className="label">Picture behind the title</span><ImageUpload value={v.imageKey} onChange={(k) => setV((x) => ({ ...x, imageKey: k }))} disabled={pending} /></div>
        <div className="grid content-start gap-3 sm:grid-cols-2">
          <label className="block"><span className="label">Title</span><input className="input" required value={v.title} maxLength={80} placeholder="Umrah with" onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
          {text('accent', 'Last words of the title, in orange', 40, 'Guidance.')}
          {text('kicker', 'Small line above it', 80, 'January 2027 group')}
          {text('arabic', 'Arabic line (optional)', 120)}
          <label className="block sm:col-span-2"><span className="label">Short text</span><textarea className="input min-h-20" value={d.summary} maxLength={400} onChange={(e) => set({ summary: e.target.value })} /></label>
        </div>
      </div>
      <Lines title="Main facts" hint="Up to 4, under the title: dates, length, place, guide." fields={[{ key: 'label', label: 'Dates', max: 30 }, { key: 'value', label: '14 to 27 Jan 2027', max: 60 }]} value={d.facts} onChange={(facts) => set({ facts })} max={4} add="Add a fact" />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block"><span className="label">Count down to (optional)</span><input type="date" className="input" value={d.date} onChange={(e) => set({ date: e.target.value })} /></label>
        {text('dateLabel', 'Words before that date', 40, 'Group departs')}
        <label className="block"><span className="label">Last day on the website (optional)</span><input type="date" className="input" value={v.showUntil} onChange={(e) => setV({ ...v, showUntil: e.target.value })} /></label>
      </div>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">{text('optionsTitle', 'Heading of the options', 60, 'Choose your room')}{text('optionsNote', 'Line under it', 300)}</div>
        <Lines title="Options" hint="What people choose from, each with its price." fields={[{ key: 'name', label: 'Quad', max: 50 }, { key: 'note', label: 'Shared room for 4', max: 120 }, { key: 'price', label: 'PKR 325,000', max: 40 }]} value={d.options} onChange={(options) => set({ options })} max={6} add="Add an option" />
      </div>
      <label className="block"><span className="label">What is included (one per line)</span><textarea className="input min-h-28" value={d.included.join('\n')} onChange={(e) => set({ included: e.target.value.split('\n').slice(0, 12) })} /></label>
      <div className="space-y-3">
        {text('cardsTitle', 'Heading of the reasons', 60, 'Why travel with us')}
        <Lines title="Reasons" hint="Up to 8 short blocks." fields={[{ key: 'title', label: 'Heading', wide: true, max: 80 }, { key: 'text', label: 'Text', wide: true, long: true, max: 400 }]} value={d.cards} onChange={(cards) => set({ cards })} max={8} add="Add a reason" />
      </div>
      <Lines title="Questions" hint="What people usually ask." fields={[{ key: 'q', label: 'Question', wide: true, max: 200 }, { key: 'a', label: 'Answer', wide: true, long: true, max: 800 }]} value={d.faqs} onChange={(faqs) => set({ faqs })} max={12} add="Add a question" />
      <div className="grid gap-3 sm:grid-cols-2">{text('whatsapp', 'WhatsApp number for this campaign (empty: the office)', 30, '92 331 4153322')}{text('button', 'Words on the button', 40, 'Reserve your seat')}</div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-primary min-h-11" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn-ghost min-h-11" onClick={onDone}>Cancel</button>
        {id === null && <span className="text-sm text-muted">It stays hidden until you press the eye.</span>}
      </div>
    </form>
  );
}

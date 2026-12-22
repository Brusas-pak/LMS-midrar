'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Award, Plus, Printer } from 'lucide-react';
import { createTemplate, setRequestStatus } from '@/app/actions/certificates';
import { ImageUpload, imgUrl } from '@/components/ImageUpload';

export type TemplateCard = { id: number; title: string; imageKey: string; issued: number };
export type RequestRow = {
  id: number; status: 'pending' | 'printed' | 'posted' | 'cancelled'; note: string; fullName: string; phone: string;
  address: string; city: string; country: string; pin: string | null; createdAt: string; code: string; template: string; student: string;
};

const STATUS_LABEL: Record<RequestRow['status'], string> = { pending: 'New', printed: 'Printed', posted: 'Posted', cancelled: 'Cancelled' };
const STATUS_STYLE: Record<RequestRow['status'], string> = {
  pending: 'bg-amber-100 text-amber-800',
  printed: 'bg-sky-100 text-sky-800',
  posted: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-gray-100 text-gray-600',
};

/** Reads the picture's real size, which the template keeps so positions stay exact. */
function sizeOf(key: string) {
  return new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error('The picture could not be read.'));
    img.src = imgUrl(key);
  });
}

export function CertificatesHome({ templates, requests, canEdit }: { templates: TemplateCard[]; requests: RequestRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const open = requests.filter((r) => r.status === 'pending' || r.status === 'printed').length;

  const create = () =>
    start(async () => {
      setError('');
      if (!key) return setError('Upload the certificate picture.');
      try {
        const { w, h } = await sizeOf(key);
        const r = await createTemplate(title, key, w, h);
        if (!r.ok) return setError(r.error);
        // Empty the form, so coming back here asks for a new certificate instead of showing this one again.
        setKey(null);
        setTitle('');
        setAdding(false);
        router.push(`/admin/certificates/${r.id}`);
      } catch (e) {
        setError((e as Error).message);
      }
    });

  return (
    <div className="mt-6 space-y-10">
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight">Templates</h2>
          {canEdit && !adding && (
            <button type="button" className="btn-primary" onClick={() => { setKey(null); setTitle(''); setError(''); setAdding(true); }}>
              <Plus size={16} /> New template
            </button>
          )}
        </div>

        {adding && (
          <div className="card mb-5 grid gap-4 p-5 md:grid-cols-[minmax(0,320px)_1fr]">
            <ImageUpload value={key} onChange={setKey} aspect="aspect-[4/3]" />
            <div className="space-y-3">
              <label className="label" htmlFor="tpl-title">Name</label>
              <input id="tpl-title" className="input" placeholder="e.g. Tajweed ul Quran – participation" value={title} onChange={(e) => setTitle(e.target.value)} />
              <p className="text-xs text-muted">
                Use the finished design with the name space left empty, as a JPG or PNG (up to 5 MB). Full size, e.g. 3200 × 2472, prints best.
              </p>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex gap-2">
                <button type="button" className="btn-primary" disabled={pending} onClick={create}>
                  {pending ? 'Creating…' : 'Create and place the name'}
                </button>
                <button type="button" className="btn-ghost" onClick={() => { setAdding(false); setKey(null); setTitle(''); setError(''); }}>Cancel</button>
              </div>
            </div>
          </div>
        )}

        {templates.length === 0 ? (
          <div className="card grid place-items-center p-10 text-center text-sm text-muted">
            <Award className="mb-2 text-brand" size={28} />
            No templates yet.
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),15rem))] gap-4">
            {templates.map((t) => (
              <Link key={t.id} href={`/admin/certificates/${t.id}`} className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imgUrl(t.imageKey)} alt="" className="aspect-[4/3] w-full bg-paper object-cover" loading="lazy" />
                <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <p className="truncate text-sm font-semibold" title={t.title}>{t.title}</p>
                  <span className="shrink-0 rounded-full bg-paper px-2.5 py-0.5 text-xs font-medium text-muted">{t.issued} issued</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold tracking-tight">
          <Printer size={18} /> Printed copy requests
          {open > 0 && <span className="rounded-full bg-brand px-2 py-0.5 text-xs text-white">{open} open</span>}
        </h2>
        {requests.length === 0 ? (
          <p className="card p-6 text-sm text-muted">No requests yet. Students can ask for a printed copy from their certificates page.</p>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="p-3">Student</th>
                  <th className="p-3">Certificate</th>
                  <th className="p-3">Post to</th>
                  <th className="p-3">Asked</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <RequestLine key={r.id} r={r} canEdit={canEdit} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function RequestLine({ r, canEdit }: { r: RequestRow; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState(r.note);
  const [error, setError] = useState('');
  const set = (status: RequestRow['status']) =>
    start(async () => {
      setError('');
      const res = await setRequestStatus(r.id, status, note);
      if (!res.ok) setError(res.error);
    });
  return (
    <tr className="border-b border-line/60 align-top last:border-0">
      <td className="p-3">
        <p className="font-medium">{r.student}</p>
        <p className="text-xs text-muted">Name on copy: {r.fullName}</p>
      </td>
      <td className="p-3">
        <p>{r.template}</p>
        <p className="font-mono text-xs text-muted">{r.code}</p>
      </td>
      <td className="p-3">
        <p className="whitespace-pre-line">{r.address}</p>
        <p>{r.city}, {r.country}</p>
        <p className="text-xs text-muted">{r.phone}</p>
        {r.pin && (
          <a className="text-xs font-semibold text-brand-600 underline underline-offset-2" href={`https://maps.google.com/?q=${encodeURIComponent(r.pin)}`} target="_blank" rel="noopener noreferrer">
            Student&apos;s location on map
          </a>
        )}
      </td>
      <td className="p-3 text-xs text-muted">{new Date(r.createdAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi' })}</td>
      <td className="space-y-2 p-3">
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
        {canEdit && (
          <>
            <input className="input py-1 text-xs" placeholder="Note (e.g. tracking number)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex flex-wrap gap-1">
              {(['pending', 'printed', 'posted', 'cancelled'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={pending}
                  onClick={() => set(s)}
                  className={`rounded-lg border px-2 py-0.5 text-xs ${r.status === s ? 'border-brand text-brand-dark' : 'border-line text-muted hover:border-brand/50'}`}
                >
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
          </>
        )}
      </td>
    </tr>
  );
}

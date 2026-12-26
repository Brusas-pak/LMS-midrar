'use client';

import { PHONE_INPUT } from '@/lib/phone';
import { useMemo, useRef, useState, useTransition } from 'react';
import { Award, Download, Printer, ShieldCheck } from 'lucide-react';
import { LocationButton } from '@/components/LocationButton';
import { cancelHardCopy, requestHardCopy } from '@/app/actions/certificates';
import { imgUrl } from '@/components/ImageUpload';
import { CertificateCanvas, type CertificateHandle, type CertValues } from '@/components/CertificateCanvas';
import { certDate, type Fields } from '@/lib/certificateFields';

export type RequestStatus = 'pending' | 'printed' | 'posted' | 'cancelled';
export type MyCert = {
  id: number; name: string; course: string; issuedOn: string; code: string; title: string;
  template: { imageKey: string; width: number; height: number; fields: Fields };
  request: { id: number; status: RequestStatus; note: string } | null;
};

const STATUS_TEXT: Record<RequestStatus, string> = {
  pending: 'Printed copy asked for. The office will print it soon.',
  printed: 'Printed. It will be posted soon.',
  posted: 'Posted to you.',
  cancelled: 'Request cancelled.',
};

const origin = () => (typeof window === 'undefined' ? '' : window.location.origin);

export function MyCertificates({ certs }: { certs: MyCert[] }) {
  if (!certs.length)
    return (
      <div className="card mt-6 grid place-items-center p-10 text-center text-sm text-muted">
        <Award className="mb-2 text-brand" size={28} />
        No certificates yet. They appear here when the institute gives one to you.
      </div>
    );
  return (
    <div className="cert-list mt-6 space-y-8">
      {certs.map((c) => (
        <CertCard key={c.id} c={c} />
      ))}
    </div>
  );
}

function CertCard({ c }: { c: MyCert }) {
  const ref = useRef<CertificateHandle>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const template = useMemo(
    () => ({ imageUrl: imgUrl(c.template.imageKey), width: c.template.width, height: c.template.height, fields: c.template.fields }),
    [c.template]
  );
  const values = useMemo<CertValues>(
    () => ({ name: c.name, course: c.course, date: certDate(c.issuedOn), code: c.code, verifyUrl: `${origin()}/verify/${c.code}` }),
    [c]
  );
  const open = c.request && c.request.status !== 'cancelled';

  return (
    <article className="card overflow-hidden">
      <div className="bg-paper/60 p-3 sm:p-5">
        <CertificateCanvas ref={ref} template={template} values={values} />
      </div>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-bold tracking-tight">{c.title}</h2>
            <p className="text-sm text-muted">
              {certDate(c.issuedOn)} · <span className="font-mono">{c.code}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/verify/${c.code}`} target="_blank" rel="noreferrer" className="cert-verify btn-ghost">
              <ShieldCheck size={16} /> Verify link
            </a>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await ref.current?.pdf(`${c.title} - ${c.name}`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Download size={16} /> {busy ? 'Making PDF…' : 'Download PDF'}
            </button>
          </div>
        </div>

        {open ? (
          <RequestState c={c} />
        ) : asking ? (
          <HardCopyForm c={c} onDone={() => setAsking(false)} />
        ) : (
          <button type="button" className="btn-ghost" onClick={() => setAsking(true)}>
            <Printer size={16} /> Ask for a printed copy
          </button>
        )}
      </div>
    </article>
  );
}

function RequestState({ c }: { c: MyCert }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const r = c.request!;
  return (
    <div className="rounded-xl bg-brand-soft/60 p-3 text-sm">
      <p className="flex items-center gap-2 font-medium"><Printer size={16} /> {STATUS_TEXT[r.status]}</p>
      {r.note && <p className="mt-1 text-muted">Note from the office: {r.note}</p>}
      {r.status === 'pending' && (
        <button
          type="button"
          className="mt-2 text-xs font-semibold text-red-700 hover:underline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await cancelHardCopy(r.id);
              if (!res.ok) setError(res.error);
            })
          }
        >
          Cancel this request
        </button>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function HardCopyForm({ c, onDone }: { c: MyCert; onDone: () => void }) {
  const [form, setForm] = useState({ fullName: c.name, phone: '', address: '', city: '', country: 'Pakistan' });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState('');

  const [pending, start] = useTransition();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <form
      className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError('');
          const r = await requestHardCopy(c.id, { ...form, lat: pin?.lat ?? null, lng: pin?.lng ?? null });
          if (!r.ok) return setError(r.error);
          onDone();
        });
      }}
    >
      <p className="text-sm font-semibold sm:col-span-2">Where should we post it?</p>
      <label className="text-xs text-muted">Name<input className="input mt-1" dir="auto" value={form.fullName} onChange={set('fullName')} required /></label>
      <label className="text-xs text-muted">Phone<input className="input mt-1" {...PHONE_INPUT} value={form.phone} onChange={set('phone')} required /></label>
      <label className="text-xs text-muted sm:col-span-2">Address<textarea className="input mt-1 min-h-16" dir="auto" value={form.address} onChange={set('address')} required /></label>
      <div className="sm:col-span-2">
        <LocationButton
          pin={pin}
          onClear={() => setPin(null)}
          hint="Optional · helps us post your printed certificate"
          onPlace={(p) => {
            setPin({ lat: p.lat, lng: p.lng });
            setForm((f) => ({
              ...f,
              address: f.address.trim() ? f.address : p.address,
              city: f.city.trim() ? f.city : p.city,
              country: p.country || f.country,
            }));
          }}
        />
      </div>
      <label className="text-xs text-muted">City<input className="input mt-1" value={form.city} onChange={set('city')} required /></label>
      <label className="text-xs text-muted">Country<input className="input mt-1" value={form.country} onChange={set('country')} /></label>
      {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{pending ? 'Sending…' : 'Send request'}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

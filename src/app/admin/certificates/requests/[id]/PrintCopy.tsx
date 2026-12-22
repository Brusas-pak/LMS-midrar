'use client';

import { useMemo, useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { imgUrl } from '@/components/ImageUpload';
import { CertificateCanvas, type CertificateHandle, type CertValues } from '@/components/CertificateCanvas';
import { certDate, type Fields } from '@/lib/certificateFields';

/** Prints only the label, in a small window of its own (text is set as text, never as HTML). */
function printLabel(l: { fullName: string; phone: string; address: string; city: string; country: string }) {
  const w = window.open('', '_blank', 'width=520,height=420');
  if (!w) return;
  const d = w.document;
  d.title = 'Postal label';
  const box = d.createElement('div');
  box.style.cssText = 'font:16px/1.5 Arial,sans-serif;border:1px dashed #999;padding:18px;margin:24px;max-width:420px;white-space:pre-line';
  for (const [text, bold] of [[l.fullName, true], [l.address, false], [`${l.city}, ${l.country}`, false], [l.phone, false]] as const) {
    const line = d.createElement('div');
    line.textContent = text;
    if (bold) line.style.fontWeight = 'bold';
    box.appendChild(line);
  }
  d.body.appendChild(box);
  w.focus();
  w.print();
}

/** The student's certificate, ready to print, and the postal label for the envelope. */
export function PrintCopy(p: {
  title: string; name: string; course: string; issuedOn: string; code: string; verifyUrl: string;
  template: { imageKey: string; width: number; height: number; fields: Fields };
  label: { fullName: string; phone: string; address: string; city: string; country: string };
}) {
  const ref = useRef<CertificateHandle>(null);
  const [busy, setBusy] = useState(false);
  const template = useMemo(
    () => ({ imageUrl: imgUrl(p.template.imageKey), width: p.template.width, height: p.template.height, fields: p.template.fields }),
    [p.template]
  );
  const values = useMemo<CertValues>(
    () => ({ name: p.name, course: p.course, date: certDate(p.issuedOn), code: p.code, verifyUrl: p.verifyUrl }),
    [p.name, p.course, p.issuedOn, p.code, p.verifyUrl]
  );
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="card overflow-hidden">
        <div className="bg-paper/60 p-3 sm:p-5">
          <CertificateCanvas ref={ref} template={template} values={values} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-muted">Print this PDF at full size (no scaling) on the certificate paper.</p>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await ref.current?.pdf(`${p.title} - ${p.name} - print`);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download size={16} /> {busy ? 'Making PDF…' : 'Download PDF to print'}
          </button>
        </div>
      </section>
      <section className="card h-fit p-4">
        <h2 className="text-sm font-bold tracking-tight">Postal label</h2>
        <div id="postal-label" className="mt-3 rounded-xl border border-dashed border-line p-4 text-sm leading-relaxed">
          <p className="font-bold">{p.label.fullName}</p>
          <p className="whitespace-pre-line">{p.label.address}</p>
          <p>{p.label.city}, {p.label.country}</p>
          <p>{p.label.phone}</p>
        </div>
        <button type="button" className="btn-ghost mt-3 w-full justify-center" onClick={() => printLabel(p.label)}>
          <Printer size={16} /> Print label
        </button>
      </section>
    </div>
  );
}
